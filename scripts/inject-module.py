# Puts a module's source into a saved CadYam story (its log entry), so a big
# module doesn't have to be pasted through write_viz_module.
import json, sys
p, js, marker = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(p)); n = [0]
def walk(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if isinstance(v, str) and v.startswith(marker): o[k] = open(js).read(); n[0] += 1
            else: walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
walk(d)
json.dump(d, open(p, 'w'), ensure_ascii=False, indent=1); print('replaced', n[0])
