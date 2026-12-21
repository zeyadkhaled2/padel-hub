import type { FeedPostItem } from './feed-store';

export type FinderExperience = 'beginner' | 'intermediate' | 'advanced';
export type FinderStyle = 'control' | 'balanced' | 'power';
export type FinderBudget = 'low' | 'mid' | 'high' | 'any';

export type FinderItem = Pick<FeedPostItem,
  'id' | 'title' | 'category' | 'priceEgp' | 'racketShape' | 'racketWeightGrams' |
  'priceLabel' | 'locationLabel' | 'conditionLabel' | 'shapeLabel' | 'weightLabel' |
  'mediaIds' | 'whatsappHref'
>;

export type FinderMatch = {
  item: FinderItem;
  score: number;
  budgetMatched: boolean;
  shapeMatched: boolean;
  weightMatched: boolean;
  missingSpecs: boolean;
};

export function matchRacketsForFinder(
  items: FinderItem[],
  experience: FinderExperience,
  style: FinderStyle,
  budget: FinderBudget,
): { matches: FinderMatch[]; isFallback: boolean } {
  const rackets = items.filter((item) => item.category === 'rackets');
  if (rackets.length === 0) return { matches: [], isFallback: false };

  const targetShape =
    style === 'control' ? 'round' : style === 'power' ? 'diamond' : 'teardrop';

  const scored: FinderMatch[] = rackets.map((item) => {
    const price = item.priceEgp ?? null;
    const budgetMatched =
      budget === 'any' ||
      (price !== null &&
        ((budget === 'low' && price < 4000) ||
          (budget === 'mid' && price >= 4000 && price <= 8000) ||
          (budget === 'high' && price > 8000)));

    const shape = item.racketShape ?? null;
    const weight = item.racketWeightGrams ?? null;
    const shapeMatched = Boolean(shape && shape === targetShape);
    const weightMatched = Boolean(
      weight !== null &&
        ((experience === 'beginner' && weight <= 360) ||
          (experience === 'intermediate' && weight >= 355 && weight <= 370) ||
          (experience === 'advanced' && weight >= 365)),
    );
    const missingSpecs = !shape && weight === null;
    const score =
      (budgetMatched ? 4 : 0) + (shapeMatched ? 3 : 0) + (weightMatched ? 2 : 0);

    return { item, score, budgetMatched, shapeMatched, weightMatched, missingSpecs };
  });

  scored.sort((a, b) => b.score - a.score);
  const strong = scored.filter(
    (entry) => entry.budgetMatched && (entry.shapeMatched || entry.weightMatched),
  );
  if (strong.length > 0) {
    return { matches: strong.slice(0, 4), isFallback: false };
  }

  const budgetOnly = scored.filter((entry) => entry.budgetMatched);
  return {
    matches: (budgetOnly.length > 0 ? budgetOnly : scored).slice(0, 4),
    isFallback: true,
  };
}
