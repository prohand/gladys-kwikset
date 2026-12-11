// -----------------------------------------------------------------------------
// User-facing texts shown by the code (action results, connection status,
// widget), in the four languages of the manifest. Gladys picks the user's
// language and falls back to `en`.
// -----------------------------------------------------------------------------

export const MESSAGES = {
  missingCredentials: {
    en: 'Fill in the e-mail and password of your Kwikset account, save, then click "Sign in".',
    fr: 'Renseignez l’e-mail et le mot de passe de votre compte Kwikset, enregistrez, puis cliquez sur « Se connecter ».',
    de: 'Geben Sie E-Mail und Passwort Ihres Kwikset-Kontos ein, speichern Sie und klicken Sie dann auf „Anmelden“.',
    es: 'Introduzca el correo y la contraseña de su cuenta Kwikset, guarde y pulse «Iniciar sesión».',
  },
  signInRequired: {
    en: 'Not signed in to Kwikset: click "Sign in" in the configuration.',
    fr: 'Non connecté à Kwikset : cliquez sur « Se connecter » dans la configuration.',
    de: 'Nicht bei Kwikset angemeldet: Klicken Sie in der Konfiguration auf „Anmelden“.',
    es: 'Sin sesión en Kwikset: pulse «Iniciar sesión» en la configuración.',
  },
  codeSentPhone: {
    en: 'Kwikset sent a verification code by SMS: type it in "Verify the code".',
    fr: 'Kwikset a envoyé un code de vérification par SMS : saisissez-le dans « Valider le code ».',
    de: 'Kwikset hat einen Bestätigungscode per SMS gesendet: Geben Sie ihn unter „Code bestätigen“ ein.',
    es: 'Kwikset envió un código de verificación por SMS: escríbalo en «Validar el código».',
  },
  codeSentEmail: {
    en: 'Kwikset sent a verification code by e-mail: type it in "Verify the code".',
    fr: 'Kwikset a envoyé un code de vérification par e-mail : saisissez-le dans « Valider le code ».',
    de: 'Kwikset hat einen Bestätigungscode per E-Mail gesendet: Geben Sie ihn unter „Code bestätigen“ ein.',
    es: 'Kwikset envió un código de verificación por correo: escríbalo en «Validar el código».',
  },
  noPendingSignIn: {
    en: 'No sign-in in progress: click "Sign in" first to receive a code.',
    fr: 'Aucune connexion en cours : cliquez d’abord sur « Se connecter » pour recevoir un code.',
    de: 'Keine Anmeldung läuft: Klicken Sie zuerst auf „Anmelden“, um einen Code zu erhalten.',
    es: 'No hay inicio de sesión en curso: pulse primero «Iniciar sesión» para recibir un código.',
  },
  sessionExpired: {
    en: 'The Kwikset session expired: click "Sign in" in the configuration.',
    fr: 'La session Kwikset a expiré : cliquez sur « Se connecter » dans la configuration.',
    de: 'Die Kwikset-Sitzung ist abgelaufen: Klicken Sie in der Konfiguration auf „Anmelden“.',
    es: 'La sesión de Kwikset caducó: pulse «Iniciar sesión» en la configuración.',
  },
  cloudUnreachable: {
    en: 'The Kwikset cloud cannot be reached, retrying at the next refresh.',
    fr: 'Le cloud Kwikset est injoignable, nouvel essai au prochain rafraîchissement.',
    de: 'Die Kwikset-Cloud ist nicht erreichbar, neuer Versuch bei der nächsten Aktualisierung.',
    es: 'No se puede acceder a la nube de Kwikset, se reintentará en la próxima actualización.',
  },
};

/** "Signed in: N locks found." */
export function signedInMessage(count) {
  return {
    en: `Signed in to Kwikset: ${count} lock(s) found. Add them from the Discovery tab.`,
    fr: `Connecté à Kwikset : ${count} serrure(s) trouvée(s). Ajoutez-les depuis l’onglet Découverte.`,
    de: `Bei Kwikset angemeldet: ${count} Schloss/Schlösser gefunden. Fügen Sie sie im Tab „Erkennung“ hinzu.`,
    es: `Sesión iniciada en Kwikset: ${count} cerradura(s) encontrada(s). Añádalas desde la pestaña Descubrimiento.`,
  };
}

/** Error under a button, without any secret. */
export function failureMessage(err) {
  const reason = err?.message ?? String(err);
  return {
    en: `Kwikset: ${reason}`,
    fr: `Kwikset : ${reason}`,
    de: `Kwikset: ${reason}`,
    es: `Kwikset: ${reason}`,
  };
}

/** Result of "lock all". */
export function lockAllMessage({ locked, failed }) {
  if (failed > 0) {
    return {
      en: `${locked} lock(s) locked, ${failed} failed.`,
      fr: `${locked} serrure(s) verrouillée(s), ${failed} en échec.`,
      de: `${locked} Schloss/Schlösser verriegelt, ${failed} fehlgeschlagen.`,
      es: `${locked} cerradura(s) bloqueada(s), ${failed} con error.`,
    };
  }
  if (locked === 0) {
    return {
      en: 'Every lock is already locked.',
      fr: 'Toutes les serrures sont déjà verrouillées.',
      de: 'Alle Schlösser sind bereits verriegelt.',
      es: 'Todas las cerraduras ya están bloqueadas.',
    };
  }
  return {
    en: `${locked} lock(s) locked.`,
    fr: `${locked} serrure(s) verrouillée(s).`,
    de: `${locked} Schloss/Schlösser verriegelt.`,
    es: `${locked} cerradura(s) bloqueada(s).`,
  };
}

/** Result of "refresh". */
export function refreshedMessage({ total, unlocked }) {
  return {
    en: `${total} lock(s) refreshed, ${unlocked} unlocked.`,
    fr: `${total} serrure(s) rafraîchie(s), ${unlocked} déverrouillée(s).`,
    de: `${total} Schloss/Schlösser aktualisiert, ${unlocked} entriegelt.`,
    es: `${total} cerradura(s) actualizada(s), ${unlocked} desbloqueada(s).`,
  };
}

// How each bolt state reads in the widget.
export const STATE_LABELS = {
  locked: { en: 'Locked', fr: 'Verrouillée', de: 'Verriegelt', es: 'Bloqueada' },
  unlocked: { en: 'Unlocked', fr: 'Déverrouillée', de: 'Entriegelt', es: 'Desbloqueada' },
  jammed: { en: 'Jammed', fr: 'Bloquée (coincée)', de: 'Blockiert', es: 'Atascada' },
  unknown: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
};
