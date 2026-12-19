"""A hot-pluggable serial device controlled by the browser test."""
import os
import pty
import sys
from pathlib import Path

link = Path(os.environ['EIE_SERIAL_PORT'])
for command in sys.stdin:
    command = command.strip()
    if command == 'plug':
        master, slave = pty.openpty()
        link.symlink_to(os.ttyname(slave))
    elif command == 'unplug':
        link.unlink()
        os.close(master)
        os.close(slave)
    else:
        os.write(master, (command+'\n').encode())
    print('ok', flush=True)
