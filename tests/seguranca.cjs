// Teste de segurança do Swile 2.0 (navegador local, sem rede externa):
// bibliotecas servidas daqui (sem CDN), CSP sem violações, texto malicioso nos dados não vira HTML/script
// em nenhuma aba nem na ficha, e o CRM se recusa a abrir dentro de outro site (clickjacking).
// Uso: node tests/seguranca.cjs   (precisa de Playwright e python3)
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8840, OTHER = 8841, BASE = `http://127.0.0.1:${PORT}/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok  ", m); } else { fail++; console.log("FAIL", m); } };
const P = tag => `<img src=x data-xss="${tag}" onerror="(window.__xss=window.__xss||[]).push('${tag}')">"'><svg data-xss="${tag}" onload="(window.__xss=window.__xss||[]).push('${tag}')">`;

(async () => {
  const root = path.resolve(__dirname, "..");
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", root], { stdio: "ignore" });
  const srv2 = spawn("python3", ["-m", "http.server", String(OTHER), "--bind", "127.0.0.1", "--directory", "/tmp"], { stdio: "ignore" });
  await new Promise(r => setTimeout(r, 900));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  const external = [];
  // Tailwind em tempo real vem de CDN (fora do alcance do teste): stub vazio. Todo o resto de fora é bloqueado e anotado.
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1:/.test(String(u)), r => {
    const u = r.request().url();
    if (/^https:\/\/cdn\.tailwindcss\.com\//.test(u)) return r.fulfill({ status: 200, contentType: "application/javascript", body: "/* stub */" });
    if (!/fonts\.(googleapis|gstatic)\.com/.test(u)) external.push(u);
    return r.abort();
  });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("swile_gateway_local", "1"); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const csp = [], errors = [];
  page.on("console", m => { const t = m.text(); if (/Content Security Policy|Refused to/i.test(t)) csp.push(t.slice(0, 200)); });
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.dismiss());
  await page.goto(BASE); await page.waitForTimeout(1500);

  ok(await page.evaluate(() => typeof window.supabase === "object" && typeof window.supabase.createClient === "function"), "supabase-js carregado do próprio site (vendor/)");
  ok(await page.evaluate(() => typeof window.Chart === "function"), "Chart.js carregado do próprio site (vendor/)");
  ok(await page.evaluate(() => !!document.querySelector('meta[http-equiv="Content-Security-Policy"]')), "página tem Content-Security-Policy");
  ok(await page.evaluate(async () => { await loadXlsx(); return typeof XLSX === "object"; }), "gerador de Excel carregado do próprio site (vendor/)");
  ok(!external.some(u => /jsdelivr/.test(u)), "nenhum pedido ao cdn.jsdelivr.net" + (external.length ? " (fora: " + external.slice(0, 3).join(", ") + ")" : ""));

  // envenena todos os textos das contas, oportunidades, follow-ups e notas e redesenha tudo
  const counts = await page.evaluate(src => {
    const p = (0, eval)(src);
    const poison = (o, tag) => { Object.keys(o).forEach(k => { if (k === "id" || /_id$/.test(k)) return; const v = o[k]; if (typeof v === "string" && !/^(https?:|\d{4}-\d\d-\d\d)/.test(v)) o[k] = p(tag + "." + k); }); };
    state.accounts.forEach(a => poison(a, "acc"));
    (state.opportunities || []).forEach(o => poison(o, "opp"));
    (state.followups || []).forEach(f => poison(f, "fu"));
    (state.interactions || []).forEach(i => poison(i, "int"));
    state.sellerName = p("seller");
    state.accounts.slice(0, 3).forEach(a => { a.website = "javascript:(window.__xss=window.__xss||[]).push('href')"; });
    persistState();
    return { a: state.accounts.length, o: (state.opportunities || []).length, f: (state.followups || []).length };
  }, P.toString());
  ok(counts.a >= 5, `dados envenenados: ${counts.a} contas, ${counts.o} oportunidades, ${counts.f} follow-ups`);
  const hits = () => page.evaluate(() => ({ ran: (window.__xss || []).splice(0), el: document.querySelectorAll("[data-xss]").length,
    href: Array.from(document.querySelectorAll("a[href]")).filter(a => /^\s*javascript:/i.test(a.getAttribute("href"))).length }));
  const bad = []; let rendered = 0;
  await page.evaluate(() => { try { refreshAllViews(); } catch (e) { console.log("refresh: " + e.message); } });
  for (const t of ["cockpit", "accounts", "pipeline", "followups", "playbook", "reports", "integrations", "supabase"]) {
    await page.evaluate(t => switchTab(t), t); await page.waitForTimeout(350);
    const h = await hits(); if (h.ran.length || h.el || h.href) bad.push(t + ": " + JSON.stringify(h).slice(0, 200));
    if (await page.evaluate(() => document.body.innerText.includes("<img src=x data-xss"))) rendered++;
  }
  const ids = await page.evaluate(() => state.accounts.slice(0, 4).map(a => a.id));
  for (const id of ids) for (const tab of ["dossie", "plano", "pat"]) {
    await page.evaluate(([id, tab]) => { try { openAccountModal(id, tab); } catch (e) { console.log("modal: " + e.message); } }, [id, tab]); await page.waitForTimeout(300);
    const h = await hits(); if (h.ran.length || h.el || h.href) bad.push("ficha " + tab + ": " + JSON.stringify(h).slice(0, 200));
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
  }
  ok(rendered >= 4, "o texto malicioso aparece como texto em " + rendered + " abas (prova de que o teste exercita a renderização)");
  ok(bad.length === 0, "nenhum dado vira HTML, script ou link javascript: nas 8 abas e na ficha" + (bad.length ? ":\n  " + bad.slice(0, 15).join("\n  ") : ""));
  ok(csp.length === 0, "sem violações de CSP" + (csp.length ? ": " + Array.from(new Set(csp)).slice(0, 5).join(" | ") : ""));

  // clickjacking: outra origem tenta abrir o CRM num iframe
  require("fs").writeFileSync("/tmp/swile_frame_test.html", `<iframe id="f" src="${BASE}" width="800" height="600"></iframe>`);
  const p2 = await ctx.newPage();
  await p2.goto(`http://127.0.0.1:${OTHER}/swile_frame_test.html`); await p2.waitForTimeout(1500);
  const fr = p2.frames().find(f => f.url().startsWith(BASE));
  const txt = fr ? await fr.evaluate(() => document.body ? document.body.innerText : "") : "";
  ok(/não abre dentro de outro site/.test(txt) && !/Carteira|Pipeline/.test(txt), "dentro de iframe de outro site o CRM não abre");
  ok(errors.filter(e => !/frame/.test(e)).length === 0, "sem erros de página" + (errors.length ? ": " + errors.slice(0, 4).join(" | ") : ""));

  console.log(`\n${pass} ok, ${fail} falhas`);
  await browser.close(); srv.kill(); srv2.kill();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
