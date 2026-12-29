package mg.cuabe.gestionbus.nativeapp;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

/** Application Android native (sans WebView) : bus CU/ABE Antsirabe. */
public class MainActivity extends Activity {

    private static final int VERT = 0xFF098E00;
    private static final int VERT_FONCE = 0xFF063B28;
    private static final int FOND = 0xFFF3F6F4;
    private static final int TEXTE = 0xFF111827;
    private static final int GRIS = 0xFF6B7280;

    private static final int ECRAN_LOGIN = 0;
    private static final int ECRAN_ACCUEIL = 1;
    private static final int ECRAN_SCAN = 2;
    private static final int ECRAN_VEHICULES = 3;
    private static final int ECRAN_PROFIL = 4;

    private int ecran = ECRAN_LOGIN;
    private JSONObject utilisateur;
    private JSONArray vehicules = new JSONArray();
    private int pageVehicules = 0;
    private String rechercheVehicules = "";

    private FrameLayout racine;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(VERT_FONCE);
        getWindow().setNavigationBarColor(VERT_FONCE);
        Api.init(this);
        racine = new FrameLayout(this);
        racine.setBackgroundColor(FOND);
        setContentView(racine);
        // Deja connecte : on verifie la session enregistree.
        Api.requestObject(this, "GET", "/auth/me", null, true, new Api.Callback() {
            @Override public void ok(JSONObject body) {
                utilisateur = body.optJSONObject("user");
                if (utilisateur != null) afficherAccueil(); else afficherLogin();
            }
            @Override public void ko(String message) { afficherLogin(); }
        });
        afficherLogin();
    }

    @Override
    public void onBackPressed() {
        if (ecran == ECRAN_ACCUEIL || ecran == ECRAN_LOGIN) {
            super.onBackPressed();
        } else {
            afficherAccueil();
        }
    }

    /* ---------------- Outils d'interface ---------------- */

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable fond(int color, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radiusDp));
        return drawable;
    }

    private GradientDrawable fondContour(int color, int strokeColor, int radiusDp) {
        GradientDrawable drawable = fond(color, radiusDp);
        drawable.setStroke(dp(1), strokeColor);
        return drawable;
    }

    private GradientDrawable degrade() {
        GradientDrawable drawable = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{0xFF0B4A34, 0xFF098E00, 0xFF0A6B8A});
        drawable.setCornerRadius(0);
        return drawable;
    }

    private TextView texte(String value, float sizeSp, int color, boolean gras) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (gras) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private EditText champ(String hint, int type) {
        EditText edit = new EditText(this);
        edit.setHint(hint);
        edit.setTextColor(TEXTE);
        edit.setHintTextColor(0xFF9CA3AF);
        edit.setTextSize(15f);
        edit.setInputType(type);
        edit.setSingleLine(true);
        edit.setBackground(fondContour(Color.WHITE, 0xFFD1D5DB, 12));
        edit.setPadding(dp(14), dp(12), dp(14), dp(12));
        return edit;
    }

    private Button bouton(String label, int color) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.setTextSize(15f);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setBackground(fond(color, 14));
        button.setPadding(dp(16), dp(12), dp(16), dp(12));
        button.setOnTouchListener((v, event) -> {
            if (event.getAction() == android.view.MotionEvent.ACTION_DOWN) {
                v.animate().scaleX(0.96f).scaleY(0.96f).setDuration(90).start();
            } else if (event.getAction() == android.view.MotionEvent.ACTION_UP
                    || event.getAction() == android.view.MotionEvent.ACTION_CANCEL) {
                v.animate().scaleX(1f).scaleY(1f).setDuration(140).start();
            }
            return false;
        });
        return button;
    }

    private TextView carte(String titre, String valeur) {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setBackground(fond(Color.WHITE, 16));
        layout.setElevation(dp(2));
        layout.setPadding(dp(12), dp(12), dp(12), dp(12));
        TextView valeurView = texte(valeur, 20f, VERT, true);
        TextView titreView = texte(titre, 11f, GRIS, false);
        layout.addView(valeurView);
        layout.addView(titreView);
        layout.setTag(valeurView);
        return wrap(layout);
    }

    /** Enveloppe une vue dans un conteneur pour rendre un TextView simple. */
    private TextView wrap(View view) {
        TextView titre = texte("", 1f, Color.TRANSPARENT, false);
        titre.setVisibility(View.GONE);
        titre.setTag(view);
        return titre;
    }

    private void apparaitre(View view, int delaiMs) {
        view.setAlpha(0f);
        view.setTranslationY(dp(18));
        view.animate().alpha(1f).translationY(0f).setStartDelay(delaiMs).setDuration(360).start();
    }

    private LinearLayout colonne() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(dp(16), dp(18), dp(16), dp(14));
        // Barre haute avec bouton deconnexion a droite.
        LinearLayout barre = new LinearLayout(this);
        barre.setOrientation(LinearLayout.HORIZONTAL);
        barre.setGravity(Gravity.END);
        TextView boutonDeconnexion = texte("Déconnexion", 12f, Color.WHITE, true);
        boutonDeconnexion.setBackground(fond(0xFFDC2626, 10));
        boutonDeconnexion.setPadding(dp(10), dp(6), dp(10), dp(6));
        boutonDeconnexion.setOnClickListener(v -> deconnecter());
        barre.addView(boutonDeconnexion);
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bp.bottomMargin = dp(8);
        layout.addView(barre, bp);
        return layout;
    }

    private void afficherVue(View contenu, int numeroEcran) {
        ecran = numeroEcran;
        racine.removeAllViews();
        racine.addView(contenu, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private TextView entete(String titre) {
        TextView view = texte(titre, 20f, VERT_FONCE, true);
        view.setPadding(0, 0, 0, dp(10));
        return view;
    }

    private TextView retour() {
        TextView view = texte("← Retour", 14f, VERT, true);
        view.setPadding(0, 0, 0, dp(8));
        view.setOnClickListener(v -> afficherAccueil());
        return view;
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    /* ---------------- Connexion ---------------- */

    private void afficherLogin() {
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackground(degrade());
        page.setGravity(Gravity.CENTER);
        page.setPadding(dp(24), dp(24), dp(24), dp(24));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(84), dp(84));
        logoParams.gravity = Gravity.CENTER_HORIZONTAL;
        page.addView(logo, logoParams);
        logo.animate().translationY(dp(-6)).setDuration(1400).setStartDelay(300).start();

        TextView titre = texte("Bus CU/ABE", 26f, Color.WHITE, true);
        titre.setGravity(Gravity.CENTER);
        titre.setPadding(0, dp(12), 0, dp(2));
        page.addView(titre);
        TextView sous = texte("Antsirabe — Espace agent", 13f, 0xCCFFFFFF, false);
        sous.setGravity(Gravity.CENTER);
        sous.setPadding(0, 0, 0, dp(18));
        page.addView(sous);

        EditText email = champ("Adresse e-mail", InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        email.setBackground(fondContour(Color.WHITE, 0xFFD1D5DB, 12));
        page.addView(email, largeur());
        EditText motDePasse = champ("Mot de passe", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        LinearLayout.LayoutParams passParams = largeur();
        passParams.topMargin = dp(10);
        page.addView(motDePasse, passParams);
        motDePasse.setImeOptions(EditorInfo.IME_ACTION_DONE);

        TextView erreur = texte("", 12f, 0xFFFFD5D5, false);
        erreur.setPadding(dp(2), dp(8), dp(2), dp(4));
        page.addView(erreur);

        Button connexion = bouton("Se connecter", VERT);
        page.addView(connexion, largeur());
        connexion.setOnClickListener(v -> {
            String mail = email.getText().toString().trim();
            String pass = motDePasse.getText().toString();
            if (mail.isEmpty() || pass.isEmpty()) { erreur.setText("Renseignez l’e-mail et le mot de passe."); return; }
            connexion.setEnabled(false);
            connexion.setText("Connexion…");
            erreur.setText("");
            cacherClavier();
            try {
                JSONObject body = new JSONObject();
                body.put("email", mail);
                body.put("password", pass);
                Api.requestObject(this, "POST", "/auth/login", body, true, new Api.Callback() {
                    @Override public void ok(JSONObject reponse) {
                        utilisateur = reponse.optJSONObject("user");
                        connexion.setEnabled(true);
                        connexion.setText("Se connecter");
                        afficherAccueil();
                    }
                    @Override public void ko(String message) {
                        connexion.setEnabled(true);
                        connexion.setText("Se connecter");
                        erreur.setText(message);
                    }
                });
            } catch (Exception e) {
                connexion.setEnabled(true);
                connexion.setText("Se connecter");
                erreur.setText("Erreur interne.");
            }
        });

        apparaitre(logo, 0);
        apparaitre(titre, 80);
        apparaitre(sous, 140);
        apparaitre(email, 200);
        apparaitre(motDePasse, 250);
        apparaitre(connexion, 300);
        afficherVue(page, ECRAN_LOGIN);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }

    private LinearLayout.LayoutParams largeur() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(8);
        return params;
    }

    private void cacherClavier() {
        View focus = getCurrentFocus();
        if (focus == null) return;
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) imm.hideSoftInputFromWindow(focus.getWindowToken(), 0);
    }

    /* ---------------- Accueil ---------------- */

    private void afficherAccueil() {
        LinearLayout page = colonne();

        LinearLayout enteteBloc = new LinearLayout(this);
        enteteBloc.setOrientation(LinearLayout.HORIZONTAL);
        enteteBloc.setGravity(Gravity.CENTER_VERTICAL);
        String nom = utilisateur == null ? "" : (utilisateur.optString("firstName", "") + " " + utilisateur.optString("lastName", "")).trim();
        if (nom.isEmpty()) nom = utilisateur == null ? "Agent" : utilisateur.optString("email", "Agent");
        TextView bonjour = texte("Bonjour, " + nom, 18f, VERT_FONCE, true);
        bonjour.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        enteteBloc.addView(bonjour);
        TextView role = texte(utilisateur == null ? "" : utilisateur.optString("role", ""), 12f, GRIS, false);
        enteteBloc.addView(role);
        page.addView(enteteBloc);
        apparaitre(enteteBloc, 0);

        // Chiffres cles (2 x 2)
        LinearLayout grille = new LinearLayout(this);
        grille.setOrientation(LinearLayout.VERTICAL);
        LinearLayout ligne1 = new LinearLayout(this);
        ligne1.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout ligne2 = new LinearLayout(this);
        ligne2.setOrientation(LinearLayout.HORIZONTAL);
        TextView[] cartes = new TextView[]{
                carte("Contrôles", "—"), carte("Conformes", "—"),
                carte("Infractions", "—"), carte("Signalements", "—")};
        for (int i = 0; i < 4; i++) {
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            p.setMargins(dp(4), dp(4), dp(4), dp(4));
            (i < 2 ? ligne1 : ligne2).addView(cartes[i].getTag() instanceof View ? (View) cartes[i].getTag() : cartes[i], p);
        }
        grille.addView(ligne1);
        grille.addView(ligne2);
        page.addView(grille, largeur());
        apparaitre(ligne1, 80);
        apparaitre(ligne2, 140);

        // Menu en mosaique (2 colonnes)
        TextView menuTitre = entete("Menu");
        LinearLayout.LayoutParams titreParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titreParams.topMargin = dp(10);
        page.addView(menuTitre, titreParams);

        LinearLayout menu = new LinearLayout(this);
        menu.setOrientation(LinearLayout.VERTICAL);
        LinearLayout rangee1 = new LinearLayout(this);
        rangee1.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout rangee2 = new LinearLayout(this);
        rangee2.setOrientation(LinearLayout.HORIZONTAL);

        View tuileScan = tuile("Scanner", "Contrôler un bus", VERT);
        tuileScan.setOnClickListener(v -> afficherScan());
        View tuileVehicules = tuile("Véhicules", "Liste en mosaïque", 0xFF0A6B8A);
        tuileVehicules.setOnClickListener(v -> afficherVehicules(""));
        View tuileProfil = tuile("Mon profil", "Compte agent", 0xFF7C3AED);
        tuileProfil.setOnClickListener(v -> afficherProfil());
        View tuileDeconnexion = tuile("Déconnexion", "Quitter le compte", 0xFFDC2626);
        tuileDeconnexion.setOnClickListener(v -> deconnecter());

        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, dp(74), 1f);
        tp.setMargins(dp(4), dp(4), dp(4), dp(4));
        rangee1.addView(tuileScan, new LinearLayout.LayoutParams(0, dp(74), 1f));
        LinearLayout.LayoutParams tp2 = new LinearLayout.LayoutParams(0, dp(74), 1f);
        tp2.setMargins(dp(4), dp(4), dp(4), dp(4));
        rangee1.addView(tuileVehicules, tp2);
        LinearLayout.LayoutParams tp3 = new LinearLayout.LayoutParams(0, dp(74), 1f);
        tp3.setMargins(dp(4), dp(4), dp(4), dp(4));
        rangee2.addView(tuileProfil, tp3);
        LinearLayout.LayoutParams tp4 = new LinearLayout.LayoutParams(0, dp(74), 1f);
        tp4.setMargins(dp(4), dp(4), dp(4), dp(4));
        rangee2.addView(tuileDeconnexion, tp4);
        menu.addView(rangee1);
        menu.addView(rangee2);
        LinearLayout.LayoutParams menuParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        menuParams.topMargin = dp(2);
        page.addView(menu, menuParams);
        apparaitre(rangee1, 200);
        apparaitre(rangee2, 260);

        afficherVue(page, ECRAN_ACCUEIL);

        Api.requestObject(this, "GET", "/iz/control/dashboard", null, true, new Api.Callback() {
            @Override public void ok(JSONObject body) {
                if (ecran != ECRAN_ACCUEIL) return;
                JSONObject scans = body.optJSONObject("scans");
                JSONObject infractions = body.optJSONObject("infractions");
                JSONObject signals = body.optJSONObject("signals");
                majCarte(cartes[0], scans == null ? 0 : scans.optInt("total", 0));
                majCarte(cartes[1], scans == null ? 0 : scans.optInt("conformes", 0));
                majCarte(cartes[2], infractions == null ? 0 : infractions.optInt("ouvertes", 0));
                majCarte(cartes[3], signals == null ? 0 : signals.optInt("nouveaux", 0));
            }
            @Override public void ko(String message) {
                if (ecran == ECRAN_ACCUEIL) toast(message);
            }
        });
    }

    private void majCarte(TextView enveloppe, int valeur) {
        Object tag = enveloppe.getTag();
        if (tag instanceof LinearLayout) {
            View enfant = ((LinearLayout) tag).getChildAt(0);
            if (enfant instanceof TextView) ((TextView) enfant).setText(String.valueOf(valeur));
        }
    }

    private View tuile(String titre, String sousTitre, int couleur) {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        layout.setPadding(dp(12), dp(10), dp(12), dp(10));
        layout.setBackground(fond(Color.WHITE, 16));
        layout.setElevation(dp(2));
        View pastille = new View(this);
        pastille.setBackground(fond(couleur, 8));
        LinearLayout.LayoutParams pp = new LinearLayout.LayoutParams(dp(26), dp(4));
        pp.bottomMargin = dp(6);
        layout.addView(pastille, pp);
        layout.addView(texte(titre, 15f, TEXTE, true));
        layout.addView(texte(sousTitre, 11f, GRIS, false));
        return layout;
    }

    private void deconnecter() {
        Api.requestObject(this, "POST", "/auth/logout", null, true, new Api.Callback() {
            @Override public void ok(JSONObject body) { finirDeconnexion(); }
            @Override public void ko(String message) { finirDeconnexion(); }
        });
    }

    private void finirDeconnexion() {
        Api.clearCookie(this);
        utilisateur = null;
        vehicules = new JSONArray();
        afficherLogin();
    }

    /* ---------------- Scan ---------------- */

    private void afficherScan() {
        LinearLayout page = colonne();
        page.addView(retour());
        TextView titre = entete("Scanner un véhicule");
        page.addView(titre);

        EditText plaque = champ("Immatriculation (ex. 1234 AB)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        page.addView(plaque, largeur());
        EditText observation = champ("Observation (facultatif)", InputType.TYPE_CLASS_TEXT);
        LinearLayout.LayoutParams op = largeur();
        page.addView(observation, op);

        TextView message = texte("", 12f, GRIS, false);
        message.setPadding(0, dp(6), 0, dp(2));
        page.addView(message);

        Button controler = bouton("Contrôler", VERT);
        page.addView(controler, largeur());

        LinearLayout resultat = new LinearLayout(this);
        resultat.setOrientation(LinearLayout.VERTICAL);
        resultat.setBackground(fond(Color.WHITE, 16));
        resultat.setElevation(dp(2));
        resultat.setPadding(dp(14), dp(14), dp(14), dp(14));
        resultat.setVisibility(View.GONE);
        TextView resultatTitre = texte("", 16f, TEXTE, true);
        TextView resultatTexte = texte("", 13f, GRIS, false);
        resultat.addView(resultatTitre);
        resultat.addView(resultatTexte);
        LinearLayout.LayoutParams rp = largeur();
        rp.topMargin = dp(14);
        page.addView(resultat, rp);

        apparaitre(titre, 0);
        apparaitre(plaque, 60);
        apparaitre(controler, 140);

        controler.setOnClickListener(v -> {
            String immat = plaque.getText().toString().trim().toUpperCase();
            if (immat.isEmpty()) { message.setText("Saisissez l’immatriculation."); return; }
            controler.setEnabled(false);
            controler.setText("Contrôle…");
            message.setText("");
            cacherClavier();
            try {
                JSONObject body = new JSONObject();
                body.put("immatriculation", immat);
                body.put("observation", observation.getText().toString().trim());
                body.put("genererInfraction", false);
                Api.requestObject(this, "POST", "/iz/control/scans", body, true, new Api.Callback() {
                    @Override public void ok(JSONObject reponse) {
                        controler.setEnabled(true);
                        controler.setText("Contrôler");
                        JSONObject scan = reponse.optJSONObject("scan");
                        String statut = scan == null ? reponse.optString("resultat", "") : scan.optString("resultat", "");
                        resultatTitre.setText(immat);
                        resultatTexte.setText(statut.isEmpty() ? "Contrôle enregistré." : "Résultat : " + statut);
                        resultat.setVisibility(View.VISIBLE);
                        apparaitre(resultat, 0);
                        if ("Conforme".equalsIgnoreCase(statut)) {
                            resultatTitre.setTextColor(0xFF15803D);
                            if (vibrer()) toast("Conforme");
                        } else {
                            resultatTitre.setTextColor(0xFFB91C1C);
                        }
                    }
                    @Override public void ko(String msg) {
                        controler.setEnabled(true);
                        controler.setText("Contrôler");
                        message.setText(msg);
                    }
                });
            } catch (Exception e) {
                controler.setEnabled(true);
                controler.setText("Contrôler");
                message.setText("Erreur interne.");
            }
        });

        afficherVue(page, ECRAN_SCAN);
    }

    private boolean vibrer() {
        try {
            android.os.Vibrator vibrateur = (android.os.Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrateur == null) return false;
            vibrateur.vibrate(60);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /* ---------------- Véhicules (mosaïque, sans défilement) ---------------- */

    private void afficherVehicules(String recherche) {
        rechercheVehicules = recherche == null ? "" : recherche;
        LinearLayout page = colonne();
        page.addView(retour());
        page.addView(entete("Véhicules"));

        LinearLayout barre = new LinearLayout(this);
        barre.setOrientation(LinearLayout.HORIZONTAL);
        EditText rechercheChamp = champ("Rechercher (plaque, propriétaire)", InputType.TYPE_CLASS_TEXT);
        rechercheChamp.setText(rechercheVehicules);
        LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        barre.addView(rechercheChamp, cp);
        Button chercher = bouton("OK", VERT);
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(dp(60), ViewGroup.LayoutParams.WRAP_CONTENT);
        bp.leftMargin = dp(8);
        barre.addView(chercher, bp);
        page.addView(barre, largeur());
        chercher.setOnClickListener(v -> {
            cacherClavier();
            afficherVehicules(rechercheChamp.getText().toString().trim());
        });

        LinearLayout grille = new LinearLayout(this);
        grille.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams gp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        gp.topMargin = dp(10);
        page.addView(grille, gp);

        LinearLayout pied = new LinearLayout(this);
        pied.setOrientation(LinearLayout.HORIZONTAL);
        Button precedent = bouton("‹", 0xFF4B5563);
        Button suivant = bouton("›", VERT);
        TextView pages = texte("", 13f, GRIS, false);
        pages.setGravity(Gravity.CENTER);
        pages.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        LinearLayout.LayoutParams nav = new LinearLayout.LayoutParams(dp(56), ViewGroup.LayoutParams.WRAP_CONTENT);
        pied.addView(precedent, nav);
        pied.addView(pages);
        LinearLayout.LayoutParams nav2 = new LinearLayout.LayoutParams(dp(56), ViewGroup.LayoutParams.WRAP_CONTENT);
        nav2.leftMargin = dp(8);
        pied.addView(suivant, nav2);
        page.addView(pied, largeur());

        afficherVue(page, ECRAN_VEHICULES);

        final int parPage = 4;
        Runnable dessiner = new Runnable() {
            @Override public void run() {
                grille.removeAllViews();
                int total = vehicules.length();
                int nbPages = Math.max(1, (int) Math.ceil(total / (double) parPage));
                if (pageVehicules >= nbPages) pageVehicules = nbPages - 1;
                if (pageVehicules < 0) pageVehicules = 0;
                pages.setText(total == 0 ? "Aucun véhicule" : ("Page " + (pageVehicules + 1) + " / " + nbPages + " — " + total + " véhicule(s)"));
                precedent.setEnabled(pageVehicules > 0);
                suivant.setEnabled(pageVehicules < nbPages - 1);
                LinearLayout rangee = null;
                for (int i = 0; i < parPage; i++) {
                    int index = pageVehicules * parPage + i;
                    if (index >= total) break;
                    if (i % 2 == 0) {
                        rangee = new LinearLayout(MainActivity.this);
                        rangee.setOrientation(LinearLayout.HORIZONTAL);
                        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
                        grille.addView(rangee, lp);
                    }
                    JSONObject row = vehicules.optJSONObject(index);
                    if (row == null) continue;
                    View carteVehicule = carteVehicule(row);
                    LinearLayout.LayoutParams cell = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
                    cell.setMargins(dp(4), dp(4), dp(4), dp(4));
                    rangee.addView(carteVehicule, cell);
                }
            }
        };
        precedent.setOnClickListener(v -> { pageVehicules--; dessiner.run(); });
        suivant.setOnClickListener(v -> { pageVehicules++; dessiner.run(); });

        Api.requestArray(this, "GET", "/iz/control/vehicles?q=" + android.net.Uri.encode(rechercheVehicules), new Api.ArrayCallback() {
            @Override public void ok(JSONArray body) {
                vehicules = body;
                pageVehicules = 0;
                if (ecran == ECRAN_VEHICULES) dessiner.run();
            }
            @Override public void ko(String message) {
                if (ecran == ECRAN_VEHICULES) toast(message);
            }
        });
    }

    private View carteVehicule(JSONObject row) {
        LinearLayout carte = new LinearLayout(this);
        carte.setOrientation(LinearLayout.VERTICAL);
        carte.setBackground(fond(Color.WHITE, 16));
        carte.setElevation(dp(2));
        carte.setPadding(dp(10), dp(10), dp(10), dp(10));
        String immat = row.optString("immatriculation", "—");
        String proprietaire = row.optString("proprietaireNom", "—");
        String statut = row.optString("statut", "—");
        TextView plaque = texte(immat, 15f, VERT_FONCE, true);
        TextView proprio = texte(proprietaire, 11f, GRIS, false);
        proprio.setMaxLines(2);
        TextView etat = texte(statut, 11f, VERT, true);
        carte.addView(plaque);
        carte.addView(proprio);
        carte.addView(etat);
        carte.setOnClickListener(v -> afficherScanAvec(immat));
        return carte;
    }

    private void afficherScanAvec(String plaque) {
        afficherScan();
        // Pre-remplit le champ d'immatriculation de l'ecran de scan.
        View vue = racine.getChildAt(0);
        // Le champ est le 3e enfant de la page (retour, titre, champ).
        if (vue instanceof LinearLayout) {
            LinearLayout page = (LinearLayout) vue;
            if (page.getChildCount() > 2 && page.getChildAt(2) instanceof EditText) {
                ((EditText) page.getChildAt(2)).setText(plaque);
            }
        }
    }

    /* ---------------- Profil ---------------- */

    private void afficherProfil() {
        LinearLayout page = colonne();
        page.addView(retour());
        page.addView(entete("Mon profil"));

        LinearLayout carteProfil = new LinearLayout(this);
        carteProfil.setOrientation(LinearLayout.VERTICAL);
        carteProfil.setBackground(fond(Color.WHITE, 16));
        carteProfil.setElevation(dp(2));
        carteProfil.setPadding(dp(14), dp(14), dp(14), dp(14));
        String prenom = utilisateur == null ? "" : utilisateur.optString("firstName", "");
        String nom = utilisateur == null ? "" : utilisateur.optString("lastName", "");
        String email = utilisateur == null ? "" : utilisateur.optString("email", "");
        String role = utilisateur == null ? "" : utilisateur.optString("role", "");
        carteProfil.addView(texte((prenom + " " + nom).trim(), 17f, TEXTE, true));
        TextView mailView = texte(email, 13f, GRIS, false);
        mailView.setPadding(0, dp(4), 0, 0);
        carteProfil.addView(mailView);
        TextView roleView = texte("Rôle : " + role, 13f, VERT, true);
        roleView.setPadding(0, dp(6), 0, 0);
        carteProfil.addView(roleView);
        page.addView(carteProfil, largeur());
        apparaitre(carteProfil, 60);

        Button deconnexion = bouton("Déconnexion", 0xFFDC2626);
        LinearLayout.LayoutParams dp2 = largeur();
        dp2.topMargin = dp(16);
        page.addView(deconnexion, dp2);
        deconnexion.setOnClickListener(v -> deconnecter());

        afficherVue(page, ECRAN_PROFIL);
    }
}
