/**
 * ranking-core.js - THE RECOMMENDATION ALGORITHM
 * ================================================
 * This file is the heart of the mini project. It is written as a tiny
 * "universal" module so the exact same code runs in two places:
 *
 *   - server/server.js   (Node.js)  -> ranks the feed API response
 *   - js/algorithm.js    (browser)  -> re-ranks instantly while sliders move
 *
 * Everything is pure JavaScript: give it the signals of a post and the
 * three weights, and it returns the transparent score breakdown.
 *
 * FINAL SCORE = (R x RecencyWeight) + (E x EngagementWeight) + (A x AffinityWeight)
 * where R, E, A are each between 0 and 100 and the weights add up to 100%.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RankingCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_WEIGHTS = { recency: 40, engagement: 35, affinity: 25 };
  var DEFAULT_HALF_LIFE_HOURS = 24;
  // A value of 0 for a weight is allowed; the three must always total 100.

  var PRESETS = {
    chronological: { label: 'Chronological', weights: { recency: 100, engagement: 0, affinity: 0 } },
    popularity: { label: 'Popularity Based', weights: { recency: 0, engagement: 100, affinity: 0 } },
    personalized: { label: 'Personalized', weights: { recency: 40, engagement: 35, affinity: 25 } }
  };

  /* ------------------------------------------------------------------ */
  /* A. RECENCY SCORE                                                    */
  /*    R = 100 x 2^(-t / H)   t = age in hours, H = half-life (24 h)     */
  /*    A brand new post scores 100, a 24 h old post scores 50,          */
  /*    a 48 h old post scores 25, and so on.                            */
  /* ------------------------------------------------------------------ */
  function recencyScore(ageHours, halfLifeHours) {
    var h = Number(halfLifeHours) > 0 ? Number(halfLifeHours) : DEFAULT_HALF_LIFE_HOURS;
    var t = Number(ageHours);
    if (!isFinite(t) || t < 0) t = 0;
    var score = 100 * Math.pow(2, -t / h);
    return clamp(score, 0, 100);
  }

  /* ------------------------------------------------------------------ */
  /* B. ENGAGEMENT SCORE                                                 */
  /*    Points     = likes + (2 x comments) + (3 x shares)               */
  /*    Normalised = 100 x log(1 + points) / log(1 + maxPoints)          */
  /*    The logarithm stops one viral post from crushing every other     */
  /*    post, so the score stays useful on a small demo data set.        */
  /* ------------------------------------------------------------------ */
  function engagementPoints(signals) {
    var likes = Number(signals.likesCount) || 0;
    var comments = Number(signals.commentsCount) || 0;
    var shares = Number(signals.sharesCount) || 0;
    return likes + 2 * comments + 3 * shares;
  }

  function engagementScore(points, maxPoints) {
    var p = Math.max(0, Number(points) || 0);
    var max = Math.max(0, Number(maxPoints) || 0);
    if (max <= 0) return 0;
    if (p >= max) return 100;
    return clamp((100 * Math.log1p(p)) / Math.log1p(max), 0, 100);
  }

  /* ------------------------------------------------------------------ */
  /* C. AFFINITY SCORE                                                   */
  /*    How close is the viewer to the author? Transparent points:        */
  /*      +40  viewer follows the author                                  */
  /*      +6   per post of this author the viewer liked   (max +20)       */
  /*      +6   per comment the viewer wrote on this author's posts        */
  /*      +5   per post of this author the viewer saved   (max +20)       */
  /*    The parts add up to at most 100, so no extra normalisation is     */
  /*    needed. `signals.affinity` supplies the raw counts.               */
  /* ------------------------------------------------------------------ */
  var AFFINITY_RULES = {
    follow: 40,
    perLike: 6, maxLike: 20,
    perComment: 6, maxComment: 20,
    perSave: 5, maxSave: 20
  };

  function affinityBreakdown(raw) {
    var a = raw || {};
    var following = a.following ? AFFINITY_RULES.follow : 0;
    var likes = Math.min((Number(a.likedCount) || 0) * AFFINITY_RULES.perLike, AFFINITY_RULES.maxLike);
    var comments = Math.min((Number(a.commentedCount) || 0) * AFFINITY_RULES.perComment, AFFINITY_RULES.maxComment);
    var saves = Math.min((Number(a.savedCount) || 0) * AFFINITY_RULES.perSave, AFFINITY_RULES.maxSave);
    return {
      following: following,
      likes: likes,
      comments: comments,
      saves: saves,
      total: clamp(following + likes + comments + saves, 0, 100)
    };
  }

  function affinityScore(raw) {
    return affinityBreakdown(raw).total;
  }

  /* ------------------------------------------------------------------ */
  /* D. WEIGHTS + FINAL SCORE                                            */
  /* ------------------------------------------------------------------ */

  /** Make any three numbers add up to exactly 100. */
  function normalizeWeights(weights) {
    var w = weights || {};
    var r = Math.max(0, Number(w.recency) || 0);
    var e = Math.max(0, Number(w.engagement) || 0);
    var a = Math.max(0, Number(w.affinity) || 0);
    var total = r + e + a;
    if (total <= 0) return Object.assign({}, DEFAULT_WEIGHTS);

    var scale = 100 / total;
    var out = {
      recency: Math.round(r * scale * 10) / 10,
      engagement: Math.round(e * scale * 10) / 10,
      affinity: Math.round(a * scale * 10) / 10
    };
    // Remove any rounding drift so the three values always total 100.
    var drift = 100 - (out.recency + out.engagement + out.affinity);
    out.affinity = Math.round((out.affinity + drift) * 10) / 10;
    return out;
  }

  /**
   * Score one post.
   * @param {object} signals {ageHours, likesCount, commentsCount, sharesCount,
   *                          affinity: {following, likedCount, commentedCount, savedCount}}
   * @param {object} weights {recency, engagement, affinity} (percentages)
   * @param {number} maxEngagementPoints the highest points in the current feed
   * @param {number} halfLifeHours
   */
  function scorePost(signals, weights, maxEngagementPoints, halfLifeHours) {
    var w = normalizeWeights(weights);
    var points = engagementPoints(signals);
    var r = recencyScore(signals.ageHours, halfLifeHours);
    var e = engagementScore(points, maxEngagementPoints);
    var affinity = affinityBreakdown(signals.affinity);

    var recencyContribution = (r * w.recency) / 100;
    var engagementContribution = (e * w.engagement) / 100;
    var affinityContribution = (affinity.total * w.affinity) / 100;

    return {
      recencyScore: round2(r),
      engagementScore: round2(e),
      affinityScore: round2(affinity.total),
      engagementPoints: points,
      affinityBreakdown: affinity,
      weights: w,
      contributions: {
        recency: round2(recencyContribution),
        engagement: round2(engagementContribution),
        affinity: round2(affinityContribution)
      },
      finalScore: round2(recencyContribution + engagementContribution + affinityContribution)
    };
  }

  /** Highest engagement points inside a list of posts (used to normalise E). */
  function maxEngagementPoints(posts) {
    var max = 0;
    (posts || []).forEach(function (p) {
      var pts = engagementPoints(p);
      if (pts > max) max = pts;
    });
    return max;
  }

  /**
   * Score and sort a list of posts.
   * Input posts must carry their raw signals (ageHours, likesCount, ...).
   * Returns a NEW array; the input is not modified.
   */
  function rankPosts(posts, weights, halfLifeHours, maxPointsOverride) {
    var list = (posts || []).slice();
    var maxPoints = Number(maxPointsOverride) > 0
      ? Number(maxPointsOverride)
      : maxEngagementPoints(list);
    var scored = list.map(function (post, index) {
      var breakdown = scorePost(post, weights, maxPoints, halfLifeHours);
      return Object.assign({}, post, { score: breakdown, _order: index });
    });

    scored.sort(function (a, b) {
      if (b.score.finalScore !== a.score.finalScore) return b.score.finalScore - a.score.finalScore;
      // Tie-breaker: the newer post wins, then the original position.
      var ta = Date.parse(a.created_at || 0) || 0;
      var tb = Date.parse(b.created_at || 0) || 0;
      if (tb !== ta) return tb - ta;
      return a._order - b._order;
    });

    scored.forEach(function (post, i) {
      post.rank = i + 1;
      delete post._order;
    });
    return scored;
  }

  /** Sort a list by creation time, newest first (the "chronological" option). */
  function chronologicalOrder(posts) {
    return (posts || []).slice().sort(function (a, b) {
      var ta = Date.parse(a.created_at || 0) || 0;
      var tb = Date.parse(b.created_at || 0) || 0;
      if (tb !== ta) return tb - ta;
      return (b.id || 0) - (a.id || 0);
    });
  }

  /**
   * Build the three orders used by the comparison chart:
   * chronological, engagement-only and personalised.
   */
  function compareOrders(posts, weights, halfLifeHours) {
    var list = (posts || []).slice();

    var chronological = chronologicalOrder(list).map(function (p, i) { return { id: p.id, rank: i + 1 }; });

    var maxPoints = maxEngagementPoints(list);
    var byEngagement = list.slice().map(function (p, i) {
      return { id: p.id, rank: 0, engagement: engagementScore(engagementPoints(p), maxPoints), _i: i };
    }).sort(function (a, b) {
      return b.engagement - a.engagement || a._i - b._i;
    }).map(function (p, i) { p.rank = i + 1; delete p._i; return p; });

    var personalized = rankPosts(list, weights, halfLifeHours).map(function (p) {
      return { id: p.id, rank: p.rank, finalScore: p.score.finalScore };
    });

    return { chronological: chronological, engagement: byEngagement, personalized: personalized };
  }

  /* ------------------------------ helpers ------------------------------ */
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  return {
    DEFAULT_WEIGHTS: DEFAULT_WEIGHTS,
    DEFAULT_HALF_LIFE_HOURS: DEFAULT_HALF_LIFE_HOURS,
    PRESETS: PRESETS,
    AFFINITY_RULES: AFFINITY_RULES,
    recencyScore: recencyScore,
    engagementPoints: engagementPoints,
    engagementScore: engagementScore,
    affinityScore: affinityScore,
    affinityBreakdown: affinityBreakdown,
    normalizeWeights: normalizeWeights,
    scorePost: scorePost,
    maxEngagementPoints: maxEngagementPoints,
    rankPosts: rankPosts,
    chronologicalOrder: chronologicalOrder,
    compareOrders: compareOrders,
    clamp: clamp,
    round2: round2
  };
});
