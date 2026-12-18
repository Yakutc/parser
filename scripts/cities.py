import re,zipfile,json
a=[r.split('\t') for r in zipfile.ZipFile('cities5000.zip').read('cities5000.txt').decode().splitlines() if '\tRU\t' in r]
cities={}
for r in sorted(a,key=lambda x:-int(x[14])):
 if r[7]=='PPLX':continue
 for name in r[3].split(','):
  if re.fullmatch('[А-ЯЁ][а-яёА-ЯЁ -]+',name):
   cities.setdefault(name.lower().replace("ё","е"),[float(i) for i in r[4:6]])
print(len(cities),cities['москва'],cities['якутск'])
parts=[{} for i in range(10)]
for k,v in cities.items():parts[sum(map(ord,k))%10][k]=v
for i,part in enumerate(parts):json.dump(part,open('public/geo'+str(i)+'.json','w'),ensure_ascii=False,separators=(',',':'))
