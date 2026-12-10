import { Navigation } from "@/components/organisms/navigation";
import { HeroSection } from "@/components/organisms/hero-section";
import { AboutSection } from "@/components/organisms/about-section";
import { ProjectsGrid } from "@/components/organisms/projects-grid";
import { ContactSection } from "@/components/organisms/contact-section";
import { Footer } from "@/components/organisms/footer";
import { JourneyProvider } from "@/components/organisms/journey-provider";
import { SceneBackdrop } from "@/components/organisms/scene-backdrop";
import { WaypointRail } from "@/components/molecules/waypoint-rail";
import { DistanceReadout } from "@/components/molecules/distance-readout";
import { loadProjects, loadSection } from "@/lib/content";
import { lightYearRange } from "@/lib/sky/readout";

export default async function Home() {
  const [hero, about, projectsSection, contact, projects] = await Promise.all([
    loadSection("hero"),
    loadSection("about"),
    loadSection("projects"),
    loadSection("contact"),
    loadProjects(),
  ]);

  return (
    <JourneyProvider>
      <SceneBackdrop
        projectStars={projects.map(({ slug, star }) => ({ slug, star }))}
        skills={about.skills}
      />
      <main className="relative z-10 text-foreground">
        <Navigation />
        <HeroSection hero={hero} />
        <AboutSection about={about} />
        <ProjectsGrid section={projectsSection} projects={projects} />
        <ContactSection contact={contact} />
        <Footer />
      </main>
      <WaypointRail />
      <DistanceReadout
        readouts={{ projects: lightYearRange(projects.map(({ star }) => star.distance)) }}
      />
    </JourneyProvider>
  );
}
