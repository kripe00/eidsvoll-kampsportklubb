"use client";

import { useTina } from "tinacms/dist/react";
import { Hero } from "./Hero";
import { ClubTrustStrip } from "./ClubTrustStrip";
import { SportSelector } from "./SportSelector";
import { News } from "./News";
import { InstagramFeed } from "./InstagramFeed";
import { MobileStickyCta } from "./MobileStickyCta";
import { tinaField } from "tinacms/dist/react";

export function HomePageClient(props: {
  data: any;
  query: string;
  variables: any;
}) {
  const { data } = useTina({
    query: props.query || "{ __typename }",
    variables: props.variables,
    data: props.data,
  });

  const hero = data?.hero || props.data?.hero;
  const rawEdges = data?.newsConnection?.edges || props.data?.newsConnection?.edges || [];

  return (
    <div>
      <Hero 
        welcomeText={hero.welcomeText} 
        highlightedText={hero.highlightedText} 
        description={hero.description} 
        backgroundImage={hero.backgroundImage} 
        parent={hero}
      />
      <ClubTrustStrip />
      <SportSelector
        id="finn-kampsport"
        disciplineCards={hero.disciplineCards}
        tinaParent={hero}
      />
      <News newsItems={rawEdges} />
      <div data-tina-field={tinaField(hero, 'instagramImages')}>
        <InstagramFeed 
          title={hero.instagramTitle}
          username={hero.instagramUsername}
          profileUrl={hero.instagramLink}
          images={hero.instagramImages}
        />
      </div>
      <MobileStickyCta />
    </div>
  );
}
