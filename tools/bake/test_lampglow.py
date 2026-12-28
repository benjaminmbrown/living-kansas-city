"""A lamp lights the place it stands at, in its own colour, and an unknown kind counts as the plain one, as on the map."""
import numpy as np
from canopy import add
from lampglow import KINDS, light

assert np.allclose(light(np.array([99])), light(np.array([0]))) and not np.allclose(light(np.array([0])), 0)
a = np.zeros((4, 4)); e = light(np.array([1]))[0, 0]; add(a, 48., 0, 0, np.array([48 * 2.5]), np.array([48 * 1.5]), np.sqrt(np.array([e]) / np.pi))
assert abs(a.sum() - e) < 1e-9 and a.argmax() == 1 * 4 + 2  # none of its light is lost, and it is in the right pixel
print('lampglow: ok')
