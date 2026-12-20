"""Régressions du tableau de bord. Chrome et Playwright Python, API simulée en mémoire."""

from collections import Counter
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def verifier(page):
    appels = Counter()
    solde = 5000
    sonde_retardee = []

    def simuler(route):
        nonlocal solde
        requete = route.request
        url = urlsplit(requete.url)
        if url.netloc == "localhost:3000" and requete.method == "GET":
            return route.continue_()
        # Aucune écriture ne quitte le navigateur, même avec une mauvaise configuration.
        if url.netloc != "localhost:4000":
            return route.abort()
        appels[url.path] += 1
        if url.path == "/ready":
            if appels[url.path] == 2:
                sonde_retardee.append(route)
                return
            resultat = {"status": "ready"}
        elif url.path == "/wallet":
            resultat = {"balanceMillimes": solde, "balancePoints": 0}
        elif url.path == "/wallet/ledger":
            resultat = []
        elif url.path == "/actions/purchase":
            solde -= 2000
            resultat = dict(actionCode="BOOST", payWith="cash", amount=2000,
                            balanceMillimes=solde, balancePoints=0)
        else:
            return route.abort()
        route.fulfill(json=resultat)

    def bouton(nom):
        return page.get_by_role("button", name=nom, exact=True)

    page.route("**/*", simuler)
    page.clock.install()
    page.goto("http://localhost:3000/", wait_until="domcontentloaded")
    expect(bouton("Recharger")).to_be_enabled(timeout=20000)
    assert appels == {"/wallet": 1, "/wallet/ledger": 1, "/ready": 1}

    # Une réponse ancienne ne doit pas écraser la disponibilité plus récente.
    with page.expect_request("http://localhost:4000/ready"):
        page.clock.fast_forward(15000)
    bouton("Actualiser").click()
    expect(bouton("Recharger")).to_be_enabled()
    assert appels["/ready"] == 3 and len(sonde_retardee) == 1
    with page.expect_response("http://localhost:4000/ready"):
        sonde_retardee[0].fulfill(status=503, json={"status": "unavailable"})
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    expect(page.get_by_text("Service disponible", exact=True)).to_be_visible()

    # Le bouton d'origine doit reprendre le focus après sa réactivation.
    acheter = bouton("Acheter BOOST")
    acheter.focus()
    page.keyboard.press("Enter")
    bouton("Confirmer l’achat").click()
    expect(page.get_by_role("dialog")).not_to_be_visible()
    expect(acheter).to_be_focused()
    assert appels["/actions/purchase"] == 1

    page.set_viewport_size({"width": 375, "height": 812})
    page.get_by_label("Identifiant du profil cible").fill("user-" + "x" * 500)
    bouton("Acheter SUPER CONNECT").click()
    expect(bouton("Confirmer l’achat")).to_be_in_viewport()
    page.keyboard.press("Escape")


if __name__ == "__main__":
    with sync_playwright() as pilote:
        navigateur = pilote.chromium.launch(channel="chrome", headless=True)
        try:
            verifier(navigateur.new_page(service_workers="block"))
            print("Régressions du tableau de bord validées.")
        finally:
            navigateur.close()
