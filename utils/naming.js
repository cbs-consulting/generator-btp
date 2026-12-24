// Letters that Unicode does not split into a base letter and an accent, and the
// German umlauts, which are written as two letters and not without the dots.
const TRANSLITERATIONS = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  å: "a",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};

/**
 * Normalizes a display name into a slug of a-z, 0-9 and single hyphens, so that
 * it is valid as a package name, MTA ID, service name, container name, etc.
 * "Müller & Söhne" becomes "mueller-soehne". A name without any such letter or
 * digit gives an empty string; `validateName` refuses those.
 *
 * @param {string} value
 * @returns {string}
 */
export function normalizeName(value) {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[äöüßæœøåłđðþı]/g, (letter) => TRANSLITERATIONS[letter])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’`´]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * A prompt validation for a name that `normalizeName` turns into a slug.
 *
 * @param {string} label - starts the message, for example "Project name"
 * @returns {(value: string) => true | string}
 */
export function validateName(label) {
  return (value) => {
    if (value.trim().length === 0) {
      return `${label} must not be empty.`;
    }
    if (normalizeName(value) === "") {
      return `${label} must contain at least one letter (a-z) or digit, because technical names are derived from it.`;
    }
    return true;
  };
}
