// Photographie les convoyeurs de près, à plusieurs instants : node outils/convoyeurs.mjs [dossier de sortie]
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'), R = new URL('..', import.meta.url).pathname, PORT = 18800 + process.pid % 90, S = process.argv[2] || R + 'captures';
const s = spawn('python3', [R + 'serveur/serveur.py'], { env: { ...process.env, SITE: R + 'site', DONNEES: '/nulle-part', BOITE: '/tmp', PORT } }); await new Promise(r => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let ko = 0;
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); p.on('pageerror', e => { ko++; console.log('ERREUR', e.stack.slice(0, 400)); }); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) { ko++; console.log('ERREUR', m.text().slice(0, 600)); } });
  await p.goto(`http://127.0.0.1:${PORT}/`, { timeout: 25000 }); await p.waitForFunction(() => document.querySelectorAll('.nom').length > 3); await p.waitForTimeout(4500); await p.screenshot({ path: S + '/convoyeurs-large.png' });
  const c = p.locator('#scene canvas'), q = await c.boundingBox(); await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2); for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(250); } for (let i = 0; i < 3; i++) { await p.waitForTimeout(900); await p.screenshot({ path: `${S}/convoyeurs-pres-${i}.png` }); }
} catch (e) { ko++; console.log(e.message); } finally { await b.close(); s.kill(); } process.exit(ko ? 1 : 0);
