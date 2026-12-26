// Vérifie que tout bouge vraiment, sur ordinateur et mobile, et que Pause fige tout : node outils/animations.mjs
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'), R = new URL('..', import.meta.url).pathname, PORT = 18700 + process.pid % 90;
const s = spawn('python3', [R + 'serveur/serveur.py'], { env: { ...process.env, SITE: R + 'site', DONNEES: '/nulle-part', BOITE: '/tmp', PORT } }); await new Promise(r => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let ko = 0;
const CALME = { maj: Date.now() / 1000 + 600, public: true, agents: [], evenements: [], crons: [], github: [], environnements: [], propositions: [], resultats: [], sessions: {}, pipelines: [JSON.parse(fs.readFileSync(R + 'site/principal.json'))] };
async function cas(nom, attendu, { mobile, reduit, avant, attente } = {}) {
  const c = await b.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }, isMobile: !!mobile, hasTouch: !!mobile, reducedMotion: reduit ? 'reduce' : 'no-preference' }), p = await c.newPage(); p.on('pageerror', e => { ko++; console.log('ERREUR', nom, e.message); });
  if (attente) await p.route('**/data.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(CALME) }));   // personne ne travaille
  if (attente) await p.addInitScript(() => { const n = performance.now.bind(performance); window.__saut = 0; performance.now = () => n() + window.__saut; });
  await p.goto(`http://127.0.0.1:${PORT}/`, { timeout: 25000 }); await p.waitForFunction(() => document.querySelectorAll('.nom').length > 3); await p.waitForTimeout(3000);
  if (attente) await p.evaluate(ms => { window.__saut = ms; }, attente); await avant?.(p); await p.waitForTimeout(1200);
  const photo = () => p.locator('#scene canvas').screenshot(), n = () => p.evaluate(() => window.__scene.mesures().images), a = await photo(), i = await n(); await p.waitForTimeout(2500); const j = await n(), bouge = !a.equals(await photo()); if (bouge !== attendu) ko++;
  console.log(bouge === attendu ? 'ok' : 'ÉCHEC', nom, ((j - i) / 2.5).toFixed(0) + ' images/s'); await c.close();
}
const pause = p => p.click('#anime');
try {
  await Promise.all([cas('ordinateur', true), cas('ordinateur, animations du système coupées', true, { reduit: true })]);
  await Promise.all([cas('ordinateur, 10 minutes sans geste', true, { attente: 600000 }), cas('ordinateur, en pause', false, { avant: pause })]);
  await Promise.all([cas('mobile, animations du système coupées', true, { mobile: true, reduit: true }), cas('pause gardée après rechargement', false, { avant: async p => { await pause(p); await p.reload(); await p.waitForTimeout(2500); } })]);
  await cas('relancé après une pause', true, { avant: async p => { await pause(p); await pause(p); } });
} catch (e) { ko++; console.log(e.message); } finally { await b.close(); s.kill(); } process.exit(ko ? 1 : 0);
