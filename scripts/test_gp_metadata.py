import json
import tempfile
import unittest
from pathlib import Path
from gp_metadata import blob_sha, metadata_for, inferred, parse_date, validated
class MetadataTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.rel="02_Troparien/Festtage/Theophanie_6.Januar.pdf"
        p=self.root/self.rel;p.parent.mkdir(parents=True);p.write_bytes(b"%PDF-1.4\n%%EOF\n")
        self.digest=blob_sha(p.read_bytes())
        self.sidecar=self.root/".gp-metadata"/(self.rel+".json");self.sidecar.parent.mkdir(parents=True)
    def tearDown(self): self.temp.cleanup()
    def write(self,**kw):
        raw={"schema":1,"pdf_sha":self.digest,**kw};self.sidecar.write_text(json.dumps(raw));return raw
    def test_explicit_fixed_feast(self):
        m=metadata_for(self.root,self.rel,None,False,None)
        self.assertEqual(m["fixed_date"],"01-06");self.assertEqual(m["books"],["menaion"])
    def test_movable_not_guessed(self):
        self.assertNotIn("books",inferred("02_Troparien/Festtage/Unklar.pdf",None,False,None))
    def test_invalid_date(self): self.assertIsNone(parse_date("31.Feb.pdf"))
    def test_reviewed(self):
        self.write(books=["menaion"],modes=[1],occasion_types="fixed",fixed_date="01-06",composer="Autor")
        m=metadata_for(self.root,self.rel,None,False,None);self.assertEqual(m["classification"],"reviewed");self.assertEqual(m["composer"],"Autor")
    def test_private_field_rejected(self):
        self.write(email="private@example.invalid");m=metadata_for(self.root,self.rel,None,False,None);self.assertEqual(m["classification"],"needs_review");self.assertNotIn("email",m)
    def test_stale_pdf(self):
        self.write(modes=[1]);(self.root/self.rel).write_bytes(b"other");self.assertEqual(metadata_for(self.root,self.rel,None,False,None)["classification"],"needs_review")
    def test_invalid_mode(self):
        self.write(modes=[9]);self.assertEqual(metadata_for(self.root,self.rel,None,False,None)["classification"],"needs_review")
    def test_date_consistency(self):
        self.write(occasion_types="pascha",fixed_date="01-06");self.assertEqual(metadata_for(self.root,self.rel,None,False,None)["classification"],"needs_review")
    def test_recording_hash_match(self):
        audio=b"ID3test";digest=blob_sha(audio);p=self.root/".gp-audio"/(digest+".mp3");p.parent.mkdir();p.write_bytes(audio)
        self.write(recordings=[{"path":p.name,"title":"Aufnahme","performer":"Chor","sha":digest}]);self.assertEqual(len(metadata_for(self.root,self.rel,None,False,None)["recordings"]),1)
        p.write_bytes(b"different");self.assertEqual(metadata_for(self.root,self.rel,None,False,None)["recordings"],[])
    def test_recording_path_rejected(self):
        self.write(recordings=[{"path":"../private.mp3","title":"Aufnahme","performer":"","sha":"a"*40}]);self.assertEqual(metadata_for(self.root,self.rel,None,False,None)["classification"],"needs_review")
    def test_archive_unchanged(self):
        self.write(versions="current");self.assertEqual(metadata_for(self.root,self.rel,None,True,None)["versions"],"archive")
if __name__=="__main__":unittest.main()
