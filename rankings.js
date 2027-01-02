import { clean } from "./engine.js";
const txt = (r) =>
  r.categoryText ??
  clean(
    [
      r.name,
      r.cuisine,
      ...(r.cuisines || []),
      r.dish,
      r.note,
      ...(r.features || []),
      ...(r.menuHighlights || []),
    ].join(" "),
  );
const has = (re) => (r) => re.test(txt(r));
const cuisine = (re) => (r) =>
  re.test(r.cuisineText ?? clean([r.cuisine, ...(r.cuisines || [])].join(" ")));
const both = (a, b) => (r) => a(r) || b(r);
const any = () => true;
const feature = (name) => (r) => (r.features || []).includes(name);
const type = (name) => (r) => r.category === name;
export const groups = [
  {
    name: "The essentials",
    description: "Broad rankings and high-value discoveries",
    lists: [
      ["Best overall", any, "score"],
      ["Customer favourites", any, "customerScore"],
      ["Best value", any, "value"],
      ["Signature dishes", (r) => !!r.dish || r.specialty != null, "specialty"],
      [
        "Rare discoveries",
        (r) =>
          (!!r.dish && r.rare) ||
          r.discovery != null ||
          has(
            /wagyu|caviar|truffle|morels|bottarga|sea urchin|snow crab|hokkaido scallop/,
          )(r),
        "discovery",
      ],
      ["Most consistent", any, "consistency"],
      ["Worth the drive", (r) => r.km >= 15, "score"],
      ["Affordable", (r) => !!r.price && r.price.length <= 2, "value"],
    ],
  },
  {
    name: "Destination dining",
    description: "Distinct experiences worth planning around",
    lists: [
      ["Omakase", has(/\bomakase\b|edomae|sushi counter/), "score"],
      [
        "Tasting menus",
        has(
          /tasting menu|seafood tasting|degustation|kaiseki|chef.s tasting|changing tasting/,
        ),
        "score",
      ],
      ["Kaiseki & kappo", has(/\bkaiseki\b|\bkappo\b/), "score"],
      [
        "Chef's counter",
        both(feature("Counter dining"), has(/chef.s counter|chef.s table/)),
        "score",
      ],
      [
        "Fine dining",
        (r) => r.price === "$$$$" || /star/i.test(r.award || ""),
        "score",
      ],
      [
        "Date night",
        (r) => r.price?.length >= 3 || feature("Romantic")(r),
        "score",
      ],
      ["Waterfront & views", feature("Great view"), "score"],
    ],
  },
  {
    name: "Fire, smoke & classics",
    description: "Specific kitchens, ingredients and cooking methods",
    lists: [
      [
        "Smokehouse & BBQ",
        has(
          /\bsmokehouse\b|\bsmoke house\b|\bbarbecue\b|\bbbq\b|\bbrisket\b|smoked ribs/,
        ),
        "score",
      ],
      ["Wood-fired", has(/wood.fire|wood.oven|woodburning/), "score"],
      [
        "Steakhouses",
        both(cuisine(/steakhouse/), has(/\bsteakhouse\b|\bsteak house\b/)),
        "score",
      ],
      [
        "Seafood",
        both(
          cuisine(/seafood|fish/),
          has(/\bseafood\b|\boyster bar\b|\blobster shack\b/),
        ),
        "score",
      ],
      ["Pizza", both(cuisine(/pizza/), has(/\bpizzeria\b|\bpizza\b/)), "score"],
      [
        "Burgers",
        both(cuisine(/burger/), has(/\bburger\b|\bburgers\b/)),
        "score",
      ],
      [
        "Fried chicken",
        has(/fried chicken|\bchick.n\b|\bchicken shop\b/),
        "score",
      ],
      [
        "Rare ingredients",
        has(
          /\bwagyu\b|\bkobe beef\b|\bcaviar\b|\btruffle\b|\bmorels\b|\bbottarga\b|\buni\b|\bsnow crab\b|\bsea urchin\b|hokkaido scallop|\bfoie gras\b/,
        ),
        "discovery",
      ],
    ],
  },
  {
    name: "Around the world",
    description: "Regional kitchens and specialist traditions",
    lists: [
      [
        "Sushi",
        both(cuisine(/sushi|sashimi/), has(/\bsushi\b|\bnigiri\b|\bsashimi\b/)),
        "score",
      ],
      ["Ramen", both(cuisine(/ramen/), has(/\bramen\b/)), "score"],
      ["Chinese dim sum", has(/dim sum|\byum cha\b/), "score"],
      [
        "Dumplings",
        has(
          /dumpling|\bkhinkali\b|\bmantisi\b|\bmomo\b|\bgyoza\b|\bxiaolongbao\b/,
        ),
        "score",
      ],
      ["Vietnamese phở", both(cuisine(/vietnamese/), has(/\bpho\b/)), "score"],
      [
        "Korean",
        both(cuisine(/korean/), has(/\bkorean\b|\bbibimbap\b|\bbulgogi\b/)),
        "score",
      ],
      ["Thai", both(cuisine(/thai/), has(/\bthai\b/)), "score"],
      [
        "Indian & Sri Lankan",
        both(
          cuisine(/indian|sri lankan/),
          has(/\bdosa\b|\btandoori\b|\bbiryani\b/),
        ),
        "score",
      ],
      [
        "Middle Eastern",
        cuisine(
          /middle eastern|lebanese|persian|turkish|syrian|iraqi|israeli|palestinian/,
        ),
        "score",
      ],
      [
        "Italian & pasta",
        both(cuisine(/italian|pasta/), has(/\bpasta\b|\btrattoria\b/)),
        "score",
      ],
      ["French", cuisine(/french/), "score"],
      [
        "Mexican & tacos",
        both(cuisine(/mexican|taco/), has(/\btacos?\b|\btaqueria\b/)),
        "score",
      ],
      ["Caribbean", cuisine(/caribbean|jamaican|haitian|trinidadian/), "score"],
      [
        "African cuisines",
        cuisine(/african|ethiopian|eritrean|somali|nigerian|ghanaian|moroccan/),
        "score",
      ],
      ["Georgian", cuisine(/georgian/), "score"],
      ["Filipino", cuisine(/filipino/), "score"],
    ],
  },
  {
    name: "Everyday occasions",
    description: "Great places for any time of day",
    lists: [
      [
        "Brunch",
        both(feature("Brunch"), has(/\bbrunch\b|\bbreakfast\b/)),
        "score",
      ],
      [
        "Cafés & coffee",
        both(type("cafe"), has(/\bcafe\b|\bcoffee\b/)),
        "score",
      ],
      [
        "Dessert",
        both(
          type("ice_cream"),
          has(/dessert|pastry|ice cream|gelato|chocolate|bakery|patisserie/),
        ),
        "score",
      ],
      ["Patios", feature("Terrace"), "score"],
      [
        "Vegetarian & vegan",
        both(
          feature("Restaurant offering vegetarian menus"),
          cuisine(/vegetarian|vegan/),
        ),
        "score",
      ],
      ["Pub food", both(type("pub"), has(/\bpub\b|\btavern\b/)), "score"],
      ["Buffet & AYCE", has(/buffet|all.you.can.eat|\bayce\b/), "score"],
      ["Bakeries", has(/bakery|boulangerie|patisserie|\bbagels?\b/), "score"],
    ],
  },
];
export const definitions = Object.fromEntries(
  groups.flatMap((g) =>
    g.lists.map(([name, match, metric]) => [name, { name, match, metric }]),
  ),
);
export const categories = Object.fromEntries(
  Object.values(definitions).map((d) => [d.name, d.match]),
);
const metricOf = (r, metric) => r[metric];
export function classifyRankings(rows, category) {
  const def = definitions[category] || definitions["Best overall"];
  const matched = rows.filter(
    (r) =>
      def.match(r) ||
      (r.categoryEvidence || []).some((x) => x.categories.includes(def.name)),
  );
  const numeric = (r, m) => Number.isFinite(metricOf(r, m));
  const compare = (m) => (a, b) =>
    metricOf(b, m) - metricOf(a, m) ||
    (b.customerScore ?? -1) - (a.customerScore ?? -1) ||
    (b.adjustedRating ?? -1) - (a.adjustedRating ?? -1) ||
    a.km - b.km ||
    a.name.localeCompare(b.name);
  const ranked = matched
    .filter((r) => numeric(r, def.metric))
    .sort(compare(def.metric));
  const rankedIds = new Set(ranked.map((r) => r.id));
  // If overall evidence isn't complete, explicitly separate recent customer-only rankings.
  const customers =
    def.metric === "score"
      ? matched
          .filter((r) => !rankedIds.has(r.id) && numeric(r, "customerScore"))
          .sort(compare("customerScore"))
      : [];
  const customerIds = new Set(customers.map((r) => r.id));
  const guideMetric = def.metric === "value" ? "guideValue" : "guideScore";
  const guides = matched
    .filter(
      (r) =>
        !rankedIds.has(r.id) &&
        !customerIds.has(r.id) &&
        numeric(r, guideMetric),
    )
    .sort(compare(guideMetric));
  const guideIds = new Set(guides.map((r) => r.id));
  const unrated = matched
    .filter(
      (r) =>
        !rankedIds.has(r.id) && !customerIds.has(r.id) && !guideIds.has(r.id),
    )
    .sort((a, b) => a.km - b.km || a.name.localeCompare(b.name));
  return { def, ranked, customers, guides, unrated, total: matched.length };
}
