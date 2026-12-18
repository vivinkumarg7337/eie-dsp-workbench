"""Exercise process lifecycle and graph routing with a test-only Engine API double."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import sys

import numpy as np
from backend.api.graph import Trial,execute
from matlab_engine.session import MatlabSession, MatlabUnavailable


class SessionLifecycle(TestCase):
    def test_reuse_graph_dispatch_release_and_failure(self):
        with TemporaryDirectory() as tmp:
            module=Path(tmp)/"matlab"
            module.mkdir()
            (module/"__init__.py").write_text("def double(x): return x\n")
            (module/"engine.py").write_text("""
import numpy as np
class Engine:
    def version(self): return 'test-double'
    def addpath(self,path,nargout): pass
    def quit(self): pass
    def eie_process_node(self,kind,x,value,sos):
        if kind=='gain': return np.asarray(x)*value
        raise ValueError('test failure')
def start_matlab(): return Engine()
""")
            service=MatlabSession()
            with patch.object(sys,"path",[tmp,*sys.path]), patch("matlab_engine.session.installed",return_value=True):
                try:
                    first=service.start()["session_id"]
                    trial=Trial(settings={},samples=[1,2,3],nodes=[
                        dict(id="in",kind="source"),dict(id="gain",kind="gain",inputs=["in"],engine="matlab",value=3),
                        dict(id="offset",kind="offset",inputs=["gain"],value=-1)])
                    with patch("backend.api.graph.session",service):
                        np.testing.assert_array_equal(execute(trial)["offset"]["values"],[2,5,8])
                    self.assertEqual(service.start()["session_id"],first)
                    with self.assertRaises(MatlabUnavailable):
                        service.run("offset",np.ones(3),0,np.empty((0,6)))
                    self.assertFalse(service.status()["running"])
                    self.assertNotEqual(service.start()["session_id"],first)
                finally:
                    service.close()
                self.assertFalse(service.status()["running"])
