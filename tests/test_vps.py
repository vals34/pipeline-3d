import json, os, pathlib, sys, tempfile, time, unittest
R = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / "hote"))
import vps

class Noms(unittest.TestCase):
    def test_aucun_argument(self):
        for args, voulu in ((["python3", "-u", "/home/x/collecte.py", "--jeton", "abc"], "python3 collecte.py"), (["node", "--cle=abc", "secret-valeur"], "python3"), (["python3", "-c", "x.py"], "python3"), (["curl", "a.py"], "python3"), ([""], "python3")):
            with self.subTest(args): self.assertEqual(vps.nom("python3", args), voulu)

class Fichiers(unittest.TestCase):
    def test_resume_leger(self):
        l = [{"pid": i, "cpu": 100 - i, "mem": i} for i in range(200)]; f = vps.fichiers({"maj": 1, "points": [[1], [2]], "processus": l, "nb_processus": 200})
        self.assertEqual(sorted(p["pid"] for p in f["vps"]["processus"]), [*range(vps.TETE), *range(200 - vps.TETE, 200)]); self.assertEqual((f["vps"]["point"], "points" in f["vps"]), ([2], False)); self.assertEqual((len(f["vps-histoire"]["points"]), len(f["vps-processus"]["processus"])), (2, 200))

class Mesures(unittest.TestCase):
    """Un faux /proc, pour des valeurs connues."""
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.p = pathlib.Path(t.name) / "proc"; self.s = pathlib.Path(t.name) / "sys"
        for d in ("net", "42", "2", "77"): (self.p / d).mkdir(parents=True)
        (self.s / "block/vda").mkdir(parents=True)
        self.ecrire({"meminfo": "MemTotal: 1000 kB\nMemFree: 100 kB\nMemAvailable: 400 kB\nBuffers: 10 kB\nCached: 200 kB\nSwapTotal: 50 kB\nSwapFree: 40 kB\n", "mounts": "/dev/vda1 /pas/la ext4 rw 0 0\n/dev/vda1 / ext4 rw 0 0\n/dev/loop1 /snap ext4 rw 0 0\n/dev/vdb /lu ext4 ro 0 0\n",
                     "loadavg": "0.5 0.4 0.3 1/2 3", "uptime": "1000.0 1.0", "42/cmdline": "python3\0/x/collecte.py\0--jeton=abc\0", "2/cmdline": "", "77/cmdline": "a\0"}); self.etat(0, 0)
        (self.p / "2/stat").write_text("2 (kthreadd) S 0 " + "0 " * 40)
        self.m = vps.Machine(self.p, self.s)
    def ecrire(self, d):
        for k, v in d.items(): (self.p / k).write_text(v)
    def etat(self, tics, o):
        self.ecrire({"stat": f"cpu {100 + tics} 0 0 {900 + tics} 0 0 0 0 0 0\ncpu0 {100 + tics} 0 0 {900 + tics} 0 0 0 0 0 0\nintr 1\n", "net/dev": f"a\nb\n  eth0: {o} 0 0 0 0 0 0 0 {2 * o} 0\n  veth1: 999999 0 0 0 0 0 0 0 9 0\n",
                     "diskstats": f"1 0 vda 1 0 {o} 0 1 0 {o} 0\n1 1 vda1 1 0 99999 0 1 0 9 0\n", "42/stat": f"42 (py (x) y) R 1 0 0 0 0 0 0 0 0 0 {tics // 2} 0 0 0 0 0 3 0 5000 0 10 0", "77/stat": "77 (a) S 1"})
    def test_valeurs(self):
        self.m.mesurer(); self.assertEqual(len(self.m.points), 0); self.etat(100, 1000); d = self.m.mesurer()
        self.assertEqual((d["cpu"]["total"], d["cpu"]["coeurs"]), (50, [50])); self.assertEqual((d["memoire"]["utilise"], d["memoire"]["swap"]), (600 * 1024, 10 * 1024)); self.assertEqual([x["nom"] for x in d["disques"]], ["/"])
        self.assertEqual((d["flux"]["rx"], d["flux"]["tx"]), (1000, 2000)); self.assertGreater(d["flux"]["lu"], 0); self.assertEqual(d["flux"]["lu"], d["flux"]["ecrit"]); self.assertEqual(len(d["points"]), 1)
        p, = d["processus"]; self.assertEqual((p["pid"], p["cpu"], p["fils"], p["etat"]), (42, 25, 3, "actif")); self.assertNotIn("abc", json.dumps(d))
    def test_compteur_remis_a_zero(self): self.etat(0, 5000); self.m.mesurer(); self.etat(10, 10); self.assertEqual(self.m.mesurer()["flux"]["recu"], 0)

@unittest.skipUnless(os.path.exists("/proc/stat"), "Linux seulement")
class Reel(unittest.TestCase):
    def attendre(self, f):
        for _ in range(100):
            if f.exists(): return True
            time.sleep(.05)
    def test_ecrit(self):
        with tempfile.TemporaryDirectory() as t:
            e = pathlib.Path(t); (e / "boite").mkdir(); vps.suivre(e, e / "boite"); f = e / "prive/vps.json"
            self.assertTrue(self.attendre(f)); d = json.loads((e / "prive/vps-processus.json").read_text()) if self.attendre(e / "prive/vps-processus.json") else {}; self.assertIn(os.getpid(), [p["pid"] for p in d["processus"]]); self.assertFalse((e / "vitrine").exists())

if __name__ == "__main__": unittest.main()
