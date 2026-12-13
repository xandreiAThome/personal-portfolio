import { Navigation } from "@/features/site/organisms/navigation";
import { HeroAboutStretch } from "@/features/home/organisms/hero-about-stretch";
import { ProjectsStretch } from "@/features/projects/organisms/projects-stretch";
import { AstrophotosStretch } from "@/features/astrophotos/organisms/astrophotos-stretch";
import { ContactStretch } from "@/features/contact/contact-stretch";
import { JourneyProvider } from "@/features/journey/organisms/journey-provider";
import { SceneBackdrop } from "@/features/journey/scene/scene-backdrop";
import { WaypointRail } from "@/features/journey/molecules/waypoint-rail";
import { DistanceReadout } from "@/features/journey/molecules/distance-readout";
import { AccessibleModeToggle } from "@/features/journey/molecules/accessible-mode-toggle";
import { EntryBar } from "@/features/journey/molecules/entry-bar";
import { loadAstrophotos, loadProjects, loadSection } from "@/features/content/lib";
import { deepSkyDistanceRange } from "@/features/journey/lib/readout-text";
import { deepSkyReadout, lightYearRange } from "@/features/sky/lib/readout";
import { personJsonLd } from "@/features/site/lib/site";

export default async function Home() {
  const [hero, about, projectsSection, astrophotosSection, contact, projects, astrophotos] =
    await Promise.all([
      loadSection("hero"),
      loadSection("about"),
      loadSection("projects"),
      loadSection("astrophotos"),
      loadSection("contact"),
      loadProjects(),
      // Drafts only in `next dev`.
      loadAstrophotos(),
    ]);
  // With no Astrophotos, the Section is left out. Its Holds, Waypoint, side-rail entry
  // and readout go with it, because the Journey visits only the Sections on the page.
  const showAstrophotos = astrophotos.length > 0;
  // Each photo has one name for its titles: the 3D name, the side rail and the index.
  const astrophotoNames = astrophotos.map(({ name }) => name);
  // Next to a distance, the readouts name the body itself, such as "Sgr A*"
  // for the photo "Galactic Core".
  const astrophotoTargets = astrophotos.map(({ bodyName, target }) => ({
    objectName: bodyName,
    distance: target.distance?.lightYears,
  }));

  return (
    <JourneyProvider
      projectStars={projects.map(({ star }) => ({ name: star.name, distance: star.distance }))}
      projectSlugs={projects.map(({ slug }) => slug)}
      astrophotoTargets={astrophotoTargets}
    >
      <SceneBackdrop
        heroHeadingParts={hero.headingParts}
        aboutHeading={about.heading}
        projectsHeading={projectsSection.heading}
        astrophotosHeading={astrophotosSection.heading}
        contactHeading={contact.heading}
        projectStars={projects.map(({ slug, title, star }) => ({ slug, title, star }))}
        skills={about.skills}
        deepSkyTargets={astrophotos.map(({ slug, target }, index) => ({
          slug,
          label: target.label,
          name: astrophotoNames[index],
          ra: target.ra,
          dec: target.dec,
          distance: target.distance?.lightYears,
        }))}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: personJsonLd(contact.socialLinks.map(({ url }) => url)),
        }}
      />
      <main className="relative text-foreground pointer-events-none">
        <Navigation showAstrophotos={showAstrophotos} />
        <HeroAboutStretch hero={hero} about={about} />
        <ProjectsStretch section={projectsSection} projects={projects} />
        {showAstrophotos && (
          <AstrophotosStretch section={astrophotosSection} astrophotos={astrophotos} />
        )}
        <ContactStretch
          contact={contact}
          astrophotoDistances={astrophotos.flatMap(({ distance }) => (distance ? [distance] : []))}
        />
      </main>
      <AccessibleModeToggle />
      <EntryBar />
      <WaypointRail
        projectTitles={projects.map(({ title }) => title)}
        astrophotoNames={astrophotoNames}
      />
      <DistanceReadout
        readouts={{
          projects: lightYearRange(projects.map(({ star }) => star.distance)),
          astrophotos: deepSkyDistanceRange(astrophotoTargets) ?? astrophotosSection.eyebrow,
        }}
        astrophotoReadouts={astrophotos.map(({ bodyName, target }) =>
          deepSkyReadout({ label: bodyName, distance: target.distance }),
        )}
      />
    </JourneyProvider>
  );
}
