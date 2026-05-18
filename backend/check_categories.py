import json
from urllib.request import urlopen

cats = ['All','Server Boards','Workstation','GPU Systems','Storage Server']

data = json.load(urlopen('http://localhost:8000/products/'))

for c in cats:
    if c == 'All':
        print(f"{c}: {len(data)}")
    else:
        matched = [p for p in data if p.get('category') == c]
        print(f"{c}: {len(matched)}")
