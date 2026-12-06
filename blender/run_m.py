"""Wrapper: blender-launcher -b -P run.py -- <char> <outdir> [mode]  — writes any traceback to <outdir>/err.txt (the launcher swallows stdout)."""
import sys, os, traceback
d = os.path.dirname(os.path.abspath(__file__)); out = os.path.abspath(sys.argv[sys.argv.index('--') + 2]); os.makedirs(out, exist_ok=True)
try:
    exec(compile(open(os.path.join(d, 'mpfb_render.py'), encoding='utf-8').read(), 'mpfb_render.py', 'exec'), {'__name__': '__main__', '__file__': os.path.join(d, 'mpfb_render.py')})
except SystemExit: pass
except BaseException: open(os.path.join(out, 'err.txt'), 'w').write(traceback.format_exc())
