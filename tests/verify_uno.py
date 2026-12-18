"""Cross-link both generated Uno sketches with the installed AVR core; no flashing."""
import io
import os
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile
from backend.deployment.embedded import firmware
from backend.pipeline.stream import Settings


def main():
    base=Path(os.environ["ARDUINO_AVR_CORE"])
    core=base/"cores/arduino"
    common=["-mmcu=atmega328p","-DF_CPU=16000000L","-DARDUINO=10819","-DARDUINO_AVR_UNO",
            "-Os","-ffunction-sections","-fdata-sections",f"-I{core}",f"-I{base/'variants/standard'}"]
    def compile(path,out,cpp):
        subprocess.run(["avr-g++" if cpp else "avr-gcc",*common,*(["-std=gnu++11","-fno-exceptions","-fno-threadsafe-statics"] if cpp else []),"-c",str(path),"-o",str(out)],check=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp)
        objs=[]
        for path in sorted(core.iterdir()):
            if path.suffix in (".S",".c",".cpp"):
                out=tmp/(path.name+".o");compile(path,out,path.suffix==".cpp");objs.append(str(out))
        archive=tmp/"core.a"
        subprocess.run(["avr-ar","rcs",str(archive),*objs],check=True)
        for bits in (16,32):
            with ZipFile(io.BytesIO(firmware(Settings(),bits,"arduino"))) as z:z.extractall(tmp)
            sketch=tmp/"WorkbenchDSP/WorkbenchDSP.cpp"
            sketch.write_text('#include <Arduino.h>\n'+sketch.with_suffix(".ino").read_text())
            compile(sketch,tmp/"sketch.o",True)
            exe=tmp/f"q{bits-1}.elf"
            subprocess.run(["avr-g++","-mmcu=atmega328p","-Wl,--gc-sections",str(tmp/"sketch.o"),str(archive),"-lm","-o",str(exe)],check=True)
            subprocess.run(["avr-size",str(exe)],check=True)


if __name__=="__main__":main()
