"""Run: PYTHONPATH=tools/bake python tools/bake/test_routes.py"""
from routes import read

S = {'KS': ['K', 'KS'], 'MO': ['MO']}
assert read('K-7', S) == read('KS 7', S) == [('KS', 7, '')], 'one highway however its number is written'
assert read('US 69;I 35', S) == [('I', 35, ''), ('US', 69, '')], 'the Interstate comes first where two share a road'
assert read('US 69 EXPR', S) == [('US', 69, 'Express')] and read('I 70 Alt', S) == [('I', 70, 'Alternate')], 'another road than the plain number'
assert read('CR-1055;Old K-10;AA;W;MO D', S) == [], 'county, former and lettered roads are not numbered highways'
assert read('K-10', {'MO': ['MO']}) == [], 'only the states asked for'
assert read('US 40;US 40', S) == [('US', 40, '')]
print('ok')
