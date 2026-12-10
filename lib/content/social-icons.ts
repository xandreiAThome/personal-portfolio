/**
 * The icon names a social link in `content/sections/contact.md` may use.
 * The contact Section maps each name to an icon, and the content schema
 * rejects any other name.
 */
export const SOCIAL_ICONS = ["FaGithub", "CiLinkedin", "MdOutlineEmail"] as const;

export type SocialIcon = (typeof SOCIAL_ICONS)[number];
