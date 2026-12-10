import { Navigation } from "@/components/organisms/navigation";
import { HeroAboutStretch } from "@/components/organisms/hero-about-stretch";
import { ProjectsStretch } from "@/components/organisms/projects-stretch";
import { AstrophotosStretch } from "@/components/organisms/astrophotos-stretch";
import { ContactSection } from "@/components/organisms/contact-section";
import { Footer } from "@/components/organisms/footer";
import { JourneyProvider } from "@/components/organisms/journey-provider";
import { SceneBackdrop } from "@/components/organisms/scene-backdrop";
import { WaypointRail } from "@/components/molecules/waypoint-rail";
import { DistanceReadout } from "@/components/molecules/distance-readout";
import { AccessibleModeToggle } from "@/components/molecules/accessible-mode-toggle";
import { EntryHud } from "@/components/molecules/entry-hud";
import { loadAstrophotos, loadProjects, loadSection } from "@/lib/content";
import { deepSkyDistanceRange } from "@/lib/journey/readout-text";
import { deepSkyReadout, lightYearRange } from "@/lib/sky/readout";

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
  // Each object has one name everywhere: the readout, the 3D name and the side rail.
  const astrophotoNames = astrophotos.map(({ target }) => target.commonName ?? target.label);
  const astrophotoTargets = astrophotos.map(({ target }, index) => ({
    objectName: astrophotoNames[index],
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
      <main className="relative text-foreground pointer-events-none">
        <Navigation showAstrophotos={showAstrophotos} />
        <HeroAboutStretch hero={hero} about={about} />
        <ProjectsStretch section={projectsSection} projects={projects} />
        {showAstrophotos && (
          <AstrophotosStretch section={astrophotosSection} astrophotos={astrophotos} />
        )}
        <div className="relative z-[25] pointer-events-auto">
          <ContactSection contact={contact} />
          <Footer />
        </div>
      </main>
      <AccessibleModeToggle />
      <EntryHud />
      <WaypointRail
        projectTitles={projects.map(({ title }) => title)}
        astrophotoNames={astrophotoNames}
      />
      <DistanceReadout
        readouts={{
          projects: lightYearRange(projects.map(({ star }) => star.distance)),
          astrophotos: deepSkyDistanceRange(astrophotoTargets) ?? "Deep sky",
        }}
        astrophotoReadouts={astrophotos.map(({ target }, index) =>
          deepSkyReadout({ label: astrophotoNames[index], distance: target.distance }),
        )}
      />
    </JourneyProvider>
  );
}
