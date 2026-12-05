"""NDMI d'une scène (spec #58) : (B08 − B11) / (B08 + B11) sur les réflectances L2A, décalage 04.00 compris."""

import numpy as np
import pytest

from sat.scenes import ndmi_mean


def test_ndmi_moyen_des_pixels():
    nir = np.array([3000, 4000], dtype="float32")
    swir = np.array([2000, 2000], dtype="float32")
    assert ndmi_mean(nir, swir, 0.0) == pytest.approx(((0.1 / 0.5) + (0.2 / 0.6)) / 2, abs=1e-4)


def test_ndmi_avec_le_decalage_de_la_base_04():
    assert ndmi_mean(np.array([4000.0]), np.array([3000.0]), -1000.0) == pytest.approx(0.1 / 0.5, abs=1e-4)


def test_ndmi_sans_pixel_exploitable():
    assert ndmi_mean(np.array([0.0, 3000.0]), np.array([2000.0, 0.0]), 0.0) is None
    assert ndmi_mean(np.array([], dtype="float32"), np.array([], dtype="float32"), 0.0) is None
