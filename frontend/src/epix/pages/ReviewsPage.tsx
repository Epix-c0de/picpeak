import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { EpixPage, EpixStatCard } from '../components/EpixPage';
import { epixReviews } from '../lib/api';
import { Star, MessageSquareText, Filter } from 'lucide-react';

type Review = {
  id: string;
  rating: number;
  review_text: string | null;
  review_source: string;
  created_at: string;
  clients: { name: string } | null;
  galleries: { name: string } | null;
};

type ReviewStats = {
  total_reviews: number;
  average_rating: number;
  five_star_count: number;
  four_star_count: number;
  three_star_count: number;
  two_star_count: number;
  one_star_count: number;
};

const Stars: React.FC<{ rating: number; size?: string }> = ({ rating, size = 'w-4 h-4' }) => (
  <span className="flex gap-0.5">
    {[1, 2, 3, 4, 5].map((s) => (
      <Star
        key={s}
        className={`${size} ${s <= rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-300 dark:text-neutral-600'}`}
      />
    ))}
  </span>
);

const ReviewsPage: React.FC = () => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await epixReviews.list();
      setReviews(res.reviews || []);
      // RPC returns TABLE rows as an array
      const raw = res.stats;
      setStats(Array.isArray(raw) ? raw[0] || null : raw || null);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const fallbackStats = useMemo(() => {
    const count = reviews.length;
    const avg = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : 0;
    const dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<number, number>;
    reviews.forEach((r) => { dist[r.rating] = (dist[r.rating] || 0) + 1; });
    return {
      total_reviews: count,
      average_rating: avg,
      five_star_count: dist[5], four_star_count: dist[4], three_star_count: dist[3],
      two_star_count: dist[2], one_star_count: dist[1],
    };
  }, [reviews]);

  const s = stats || fallbackStats;
  const distribution = [
    { stars: 5, count: s.five_star_count },
    { stars: 4, count: s.four_star_count },
    { stars: 3, count: s.three_star_count },
    { stars: 2, count: s.two_star_count },
    { stars: 1, count: s.one_star_count },
  ];
  const maxCount = Math.max(...distribution.map((d) => d.count), 1);

  const filtered = filter === null ? reviews : reviews.filter((r) => r.rating === filter);

  return (
    <EpixPage title="Reviews" subtitle="Client feedback and ratings for your work">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-accent-dark/30 bg-accent-dark/5 p-4">
          <span className="text-sm text-neutral-500 dark:text-neutral-400">Average Rating</span>
          <p className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {s.average_rating.toFixed(1)}
          </p>
          <div className="mt-1"><Stars rating={Math.round(s.average_rating)} /></div>
        </div>
        <EpixStatCard label="Total Reviews" value={s.total_reviews} icon={<MessageSquareText className="w-4 h-4" />} />
        <EpixStatCard label="5-Star Reviews" value={s.five_star_count} icon={<Star className="w-4 h-4" />} />
        <EpixStatCard
          label="This Month"
          value={reviews.filter((r) => new Date(r.created_at).getMonth() === new Date().getMonth()).length}
          icon={<Star className="w-4 h-4" />}
        />
      </div>

      {/* Distribution */}
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5">
        <p className="mb-4 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          Rating Distribution
        </p>
        <div className="space-y-2.5">
          {distribution.map((d) => (
            <button
              key={d.stars}
              onClick={() => setFilter(filter === d.stars ? null : d.stars)}
              className={`flex w-full items-center gap-3 rounded-md px-2 py-1.5 transition-colors ${
                filter === d.stars ? 'bg-accent-dark/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
              }`}
            >
              <span className="flex w-14 flex-shrink-0 items-center gap-1 text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                {d.stars}<Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              </span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                <span
                  className="block h-full rounded-full bg-amber-400 transition-all"
                  style={{ width: `${(d.count / maxCount) * 100}%` }}
                />
              </span>
              <span className="w-8 text-right text-sm font-medium text-neutral-500 dark:text-neutral-400">
                {d.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Filter chips */}
      <div className="flex items-center gap-2">
        <Filter className="w-4 h-4 text-neutral-400" />
        <button
          onClick={() => setFilter(null)}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
            filter === null
              ? 'bg-accent-dark text-white'
              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
          }`}
        >
          All
        </button>
        {[5, 4, 3, 2, 1].map((n) => (
          <button
            key={n}
            onClick={() => setFilter(filter === n ? null : n)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              filter === n
                ? 'bg-accent-dark text-white'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
            }`}
          >
            {n}★
          </button>
        ))}
      </div>

      {/* Review list */}
      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading reviews...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
          <p className="text-neutral-500 dark:text-neutral-400 text-lg">No reviews yet</p>
          <p className="text-neutral-400 text-sm mt-1">
            {filter ? 'No reviews with this rating' : 'Reviews will appear here after clients rate their gallery'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <div
              key={r.id}
              className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-dark/10 text-sm font-bold text-accent-dark">
                    {(r.clients?.name || '?').charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {r.clients?.name || 'Unknown client'}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {r.galleries?.name || 'Gallery'}
                      {' · '}
                      <span className="uppercase">{r.review_source}</span>
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <Stars rating={r.rating} />
                  <p className="mt-1 text-xs text-neutral-400">
                    {new Date(r.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
              </div>
              {r.review_text && (
                <p className="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  {r.review_text}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Request panel */}
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5">
        <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Request Reviews</p>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          Send review requests to clients who haven't left feedback yet — go to{' '}
          <span className="font-medium text-accent-dark">Clients → Gallery → Request review</span>{' '}
          via SMS or WhatsApp.
        </p>
      </div>
    </EpixPage>
  );
};

export default ReviewsPage;
