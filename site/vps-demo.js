// Mesures inventées, pour montrer la page sans serveur : vps.html?demo
const Go = 1024 ** 3, Mo = 1024 ** 2, onde = (t, a, b, p) => a + b * (.5 + .3 * Math.sin(t / p) + .2 * Math.sin(t / p * 3.7 + 1)), point = t => [t, onde(t, 8, 60, 47), onde(t, 41, 9, 190), onde(t, 2e4, 9e5, 23), onde(t, 1e4, 3e5, 31), onde(t, 0, 4e6, 17), onde(t, 5e4, 7e6, 29)];
const NOMS = [['node build.mjs', 'demo', 700], ['java', 'demo', 1900], ['k3s-server', 'root', 820], ['python3 collecte.py', 'demo', 38], ['containerd', 'root', 120], ['chrome', 'demo', 410], ['traefik', '65532', 96], ['postgres', '999', 210], ['cloudflared', 'root', 44], ['sshd', 'root', 9], ['systemd', 'root', 13], ['bash', 'demo', 5]];
export function donnees() {
  const t = Math.floor(Date.now() / 2000) * 2, points = Array.from({ length: 300 }, (_, i) => point(t - 598 + 2 * i)), [, c, m, recu, envoye, lu, ecrit] = points.at(-1), total = 24 * Go;
  const processus = NOMS.map(([nom, qui, mem], i) => ({ pid: 400 + i * 317, nom, qui, etat: i < 2 ? 'actif' : 'attend', cpu: Math.round(c * [.5, .2, .1, .05, .04, .03, .02, .01, .01, 0, 0, 0][i] * 10) / 10, mem: mem * Mo, fils: 1 + i * 3 % 14, age: 90 + i * i * 9000 }));
  return { demo: true, maj: t, uptime: 1234567, charge: [2.1, 1.7, 1.2], cpu: { total: c, vole: 0, coeurs: Array.from({ length: 8 }, (_, i) => onde(t + i * 37, 2, 85, 19 + i)) }, memoire: { total, utilise: total * m / 100, disponible: total * (1 - m / 100), cache: 8 * Go, swap_total: 4 * Go, swap: .3 * Go }, flux: { rx: 320 * Go, tx: 95 * Go, recu, envoye, lu, ecrit },
    disques: [{ nom: '/', total: 400 * Go, utilise: 220 * Go, libre: 180 * Go, pc: 55 }, { nom: '/sauvegardes', total: 100 * Go, utilise: 93 * Go, libre: 7 * Go, pc: 93 }], points, processus, nb_processus: processus.length };
}
