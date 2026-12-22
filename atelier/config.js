/**
 * Configuration de la PWA Atelier Cuervo (/atelier/).
 *
 * Aucun secret ici :
 *  - GOOGLE_CLIENT_ID est public par conception (protégé par origines autorisées + mode Test Google).
 *  - ALLOWED_EMAIL_HASHES stocke uniquement le hash SHA-256 (minuscules) des comptes Google
 *    autorisés, pour ne pas exposer l'adresse Gmail personnelle en clair dans le dépôt public.
 *
 * Pour calculer un nouveau hash (si besoin d'ajouter un compte de test) :
 *   echo -n "ton.email@gmail.com" | shasum -a 256
 */
export const CONFIG = {
  GOOGLE_CLIENT_ID: '656565128443-qahdk50lo8avibsnl55n3fajvjojev3m.apps.googleusercontent.com',
  DRIVE_FOLDER_ID: '1OZrgn6loc74lbrcxSvTHNDcnL2u2aOwP',
  ALLOWED_EMAIL_HASHES: [
    'f1da699cb4b6ce5300616fb8b2fb15526ee6e1433e1800e96bf28b74db2eedde'
  ],
  SCOPES: 'https://www.googleapis.com/auth/drive email',
  PUBLIC_SITE_URL: 'https://cuervo.fr',
  IMAGE_MAX_DIM: 2000,
  IMAGE_JPEG_QUALITY: 0.9
};
