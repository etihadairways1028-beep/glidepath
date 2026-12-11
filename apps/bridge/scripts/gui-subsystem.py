"""Mark the Bridge exe as a Windows (GUI) program, so no console window opens.
Node makes stdin/stdout/stderr point at NUL when there's no console, and the Bridge shows
its own window (and a message box if it can't start), so nothing is lost."""
import sys
import pefile

path = sys.argv[1]
pe = pefile.PE(path)
before = pe.OPTIONAL_HEADER.Subsystem
pe.OPTIONAL_HEADER.Subsystem = 2  # IMAGE_SUBSYSTEM_WINDOWS_GUI
pe.OPTIONAL_HEADER.CheckSum = pe.generate_checksum()
data = pe.write()
pe.close()
with open(path, "wb") as f:
    f.write(data)
print(f"Subsystem {before} -> 2 (Windows GUI): {path}")
