/** The public address of the site. Canonical URLs, share images and the sitemap use it. */
export const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://xandreiat.homes";

export const SITE_NAME = "Ellexandrei Esponilla";
export const SITE_TITLE = "Ellexandrei Esponilla | Cosmic Portfolio";
export const SITE_DESCRIPTION =
  "Projects and astrophotos by Ellexandrei Esponilla, a computer science student at De La Salle University and a software quality assurance intern at Diwa Learning Systems.";

/**
 * The schema.org Person for the home page, as JSON-LD text that is safe to put in a
 * <script> tag. `profileUrls` become `sameAs`. Only http(s) links count as profiles, so
 * a mailto: link is left out.
 */
export function personJsonLd(profileUrls: string[]): string {
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    jobTitle: "Software Quality Assurance Intern",
    worksFor: { "@type": "Organization", name: "Diwa Learning Systems" },
    alumniOf: { "@type": "CollegeOrUniversity", name: "De La Salle University" },
    sameAs: profileUrls.filter((url) => /^https?:\/\//.test(url)),
  };
  // Escape "<" so that no string in the data can close the script tag.
  return JSON.stringify(person).replace(/</g, "\\u003c");
}
