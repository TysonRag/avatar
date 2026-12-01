// Ten+ festive postcard themes. One is picked at random for each guest.
// Admin can switch themes on/off. Prompts never ask for text or logos:
// the greeting and the Alviva / Impactful logos are added by code so they are always exact.

export const THEMES = [
  {
    id: "alpine-cabin",
    name: "Cosy Alpine Cabin",
    greeting: "Season's Greetings",
    scene: "on the porch of a cosy log cabin in snowy mountains, wearing a chunky knitted festive jumper and scarf, warm fairy lights and a wreath on the door, gentle snowfall",
    style: "cinematic, photorealistic portrait photography with soft warm light"
  },
  {
    id: "santas-workshop",
    name: "Santa's Workshop",
    greeting: "Merry Christmas",
    scene: "inside Santa's magical toy workshop, surrounded by wooden toys, wrapped gifts, glowing lanterns and shelves of ribbons, wearing a festive red-and-green outfit with a Santa hat",
    style: "photorealistic with a touch of storybook magic, warm golden lighting"
  },
  {
    id: "mzansi-summer",
    name: "Mzansi Summer Christmas",
    greeting: "Happy Holidays",
    scene: "on a sunny South African beach at golden hour, wearing a Santa hat and sunglasses, a palm tree decorated with baubles and tinsel, wrapped gifts in the sand and a calm turquoise ocean",
    style: "vibrant, sun-drenched photorealistic holiday photography"
  },
  {
    id: "fireside",
    name: "Fireside Celebration",
    greeting: "Warm Festive Wishes",
    scene: "in an elegant living room beside a glowing fireplace with stockings, a tall decorated Christmas tree with gold and teal ornaments, holding a mug of hot chocolate",
    style: "warm, cosy, photorealistic interior portrait with shallow depth of field"
  },
  {
    id: "winter-lights",
    name: "Winter Wonderland Lights",
    greeting: "Season's Greetings",
    scene: "in a city square at night beside a giant illuminated Christmas tree, wearing an elegant winter coat, surrounded by sparkling fairy lights and soft bokeh",
    style: "cinematic night photography, glowing lights, rich deep blues and gold"
  },
  {
    id: "gingerbread",
    name: "Gingerbread Village",
    greeting: "Merry Christmas",
    scene: "in a whimsical village of gingerbread houses with candy-cane lamp posts, gumdrop roofs and icing snow, wearing a festive jumper",
    style: "polished, high-end 3D animated film style, playful and colourful, character still clearly recognisable"
  },
  {
    id: "vintage-card",
    name: "Vintage Christmas Card",
    greeting: "Compliments of the Season",
    scene: "framed by a holly wreath with a vintage snowy village and a horse-drawn sleigh in the background, wearing classic festive winter clothing",
    style: "1950s mid-century retro holiday card illustration, gouache textures, nostalgic palette"
  },
  {
    id: "sleigh-ride",
    name: "Sleigh Ride Under the Stars",
    greeting: "Joyful Holidays",
    scene: "riding in a golden sleigh pulled by reindeer, flying over snowy pine forests under a starry sky with teal northern lights",
    style: "magical, cinematic fantasy illustration with photorealistic face"
  },
  {
    id: "bushveld-sunset",
    name: "Bushveld Festive Sunset",
    greeting: "Happy Holidays",
    scene: "in the African bushveld at sunset, under an acacia tree decorated with lanterns and fairy lights, a festive outdoor table with gifts, giraffe silhouettes in the far distance",
    style: "warm golden-hour photorealistic photography"
  },
  {
    id: "snow-globe",
    name: "Inside a Snow Globe",
    greeting: "Season's Greetings",
    scene: "inside a magical glass snow globe with a tiny snowy village, sparkling snowflakes swirling around them, wearing a cosy winter outfit",
    style: "enchanting, highly detailed photorealistic fantasy"
  },
  {
    id: "cape-town-lights",
    name: "Cape Town Festive Lights",
    greeting: "Warm Festive Wishes",
    scene: "at a festive harbour waterfront at dusk with Table Mountain in the background, strings of Christmas lights and a giant decorated tree",
    style: "vibrant dusk travel photography, photorealistic"
  },
  {
    id: "nutcracker",
    name: "Nutcracker Magic",
    greeting: "Merry Christmas",
    scene: "on a grand theatre stage with giant nutcracker soldiers, sugar-plum decorations, red velvet curtains and a towering tree, wearing an elegant festive outfit",
    style: "rich classical oil-painting style with dramatic theatre lighting"
  }
];

export function buildPrompt(theme) {
  return [
    "Transform the selfie in this image into a premium, festive Christmas postcard picture.",
    "Keep the SAME person (or people): preserve their exact face, facial features, skin tone, age, hairstyle, glasses and expression so they are instantly recognisable. Do not change their ethnicity, body type or gender.",
    "Show them from roughly the chest up as the clear hero of the image, happy and smiling.",
    `Scene: ${theme.scene}.`,
    `Style: ${theme.style}.`,
    "Colour accents: deep navy blue, teal and golden yellow alongside classic festive colours.",
    "Family-friendly, tasteful and professional.",
    "IMPORTANT: do not add any text, letters, words, numbers, logos, signatures or watermarks anywhere in the image."
  ].join(" ");
}
