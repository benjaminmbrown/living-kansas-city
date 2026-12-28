"""A train blows for each road once, at the right second, and not for a road that crosses another track."""
import numpy as np
from horns import along
fwd = lambda x, y: (np.asarray(x) * 1e5, np.asarray(y) * 1e5)   # a flat world: a degree is 100 km
line = [0, 0, 30, 0, 0, 10000, 30, 100, 0, 10000, 30, 150]      # 1 km east in 100 s, another in 50 s
assert along(line, [(.005, 0), (.0051, 0), (.015, .00005), (.012, .001)], fwd) == [50.0, 125.0]
assert along(line, [], fwd) == []
print('horns: ok')
