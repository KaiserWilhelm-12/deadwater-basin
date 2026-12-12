import sys, os, traceback
d = os.path.dirname(os.path.abspath(__file__)); out = os.path.abspath(sys.argv[sys.argv.index('--') + 2]); os.makedirs(out, exist_ok=True)
try: exec(compile(open(os.path.join(d, 'layers_render_v2.py'), encoding='utf-8').read(), 'layers_render_v2.py', 'exec'), {'__name__': '__main__', '__file__': os.path.join(d, 'layers_render_v2.py')})
except SystemExit: pass
except BaseException: open(os.path.join(out, 'err_%s.txt' % sys.argv[sys.argv.index('--') + 1]), 'w').write(traceback.format_exc())

