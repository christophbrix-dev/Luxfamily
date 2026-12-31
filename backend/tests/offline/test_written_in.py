"""The language is said where it is clear, and only there."""
import pytest

from written_in import written_in

LB = "Mir invitéieren iech häerzlech op eise Concert an der Kierch, mat der Chorale an dem Orchester, an duerno gëtt et eppes ze drénken fir jiddereen."
FR = "Nous vous invitons cordialement à notre concert dans la salle du village, avec les enfants de la chorale et un verre pour tous après la musique."
DE = "Vorfreude auf Weihnachten und kreative Ferientage für die ganze Familie: 05.–06.12. | täglich vom 21.12.2026 bis 03.01.2027 mit Kutsche und Tieren."


@pytest.mark.parametrize("text, lang", [
    (LB, "lb"), (FR, "fr"), (DE + " Tarif: Demi-journée (09h30) 20€, Enfants de moins de 3 ans", "de"),
    ("Join us for a walk through the old town with your children and stay for a hot drink at the end.", "en"),
    (f"{LB} {FR}", None), (f"{LB} {FR} {DE}", None), ("Concert mam Orchester", None), ("", None), (None, None),
])
def test_language(text, lang):
    assert written_in(text) == lang
