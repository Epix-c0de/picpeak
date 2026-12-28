import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage } from '../components/EpixPage';
import { epixBts } from '../lib/api';
import { Film, Megaphone, Plus, Eye, Heart, MousePointerClick, Send } from 'lucide-react';

type BtsPost = {
  id: string;
  title: string | null;
  caption: string | null;
  media_url: string;
  media_type: 'image' | 'video';
  category: string | null;
  shoot_type: string | null;
  visibility: string | null;
  is_active: boolean;
  expires_at: string | null;
  scheduled_for: string | null;
  views_count: number;
  likes_count: number;
  clicks_count: number;
  comments_count: number;
  shares_count: number;
  created_at: string;
};

type Announcement = {
  id: string;
  title: string;
  description: string | null;
  content: string | null;
  tag: string | null;
  cta: string | null;
  category: string | null;
  visibility: string | null;
  is_active: boolean;
  is_published: boolean | null;
  expires_at: string | null;
  scheduled_for: string | null;
  created_at: string;
};

type Tab = 'posts' | 'announcements';
type DetailKind = 'post' | 'announcement';

const BTSPage: React.FC = () => {
  const [tab, setTab] = useState<Tab>('posts');
  const [posts, setPosts] = useState<BtsPost[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [composing, setComposing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Post composer
  const [postTitle, setPostTitle] = useState('');
  const [postMedia, setPostMedia] = useState('');
  const [postType, setPostType] = useState<'image' | 'video'>('image');
  const [postCategory, setPostCategory] = useState('');

  // Announcement composer
  const [annTitle, setAnnTitle] = useState('');
  const [annDescription, setAnnDescription] = useState('');
  const [annTag, setAnnTag] = useState('');
  const [annCta, setAnnCta] = useState('');

  // Moderation detail
  const [detail, setDetail] = useState<{ kind: DetailKind; id: string } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailSaving, setDetailSaving] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [dDraft, setDDraft] = useState({
    title: '',
    caption: '',
    description: '',
    category: '',
    visibility: 'global',
    is_active: true,
    expires_at: '',
    scheduled_for: '',
  });

  const toLocalInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 16) : '');
  const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

  const openDetail = async (kind: DetailKind, id: string) => {
    setDetail({ kind, id });
    setDetailError('');
    setDetailLoading(true);
    try {
      const res = kind === 'post' ? await epixBts.post(id) : await epixBts.announcement(id);
      const row = kind === 'post' ? res.post : res.announcement;
      setDDraft({
        title: row.title || '',
        caption: row.caption || row.description || '',
        description: row.description || '',
        category: row.category || '',
        visibility: row.visibility || 'global',
        is_active: Boolean(row.is_active),
        expires_at: toLocalInput(row.expires_at),
        scheduled_for: toLocalInput(row.scheduled_for),
      });
    } catch (e: any) {
      setDetailError(e?.response?.data?.error || 'Failed to load this item');
    }
    setDetailLoading(false);
  };

  const closeDetail = () => {
    setDetail(null);
    setDetailError('');
  };

  const saveDetail = async () => {
    if (!detail) return;
    setDetailSaving(true);
    setDetailError('');
    try {
      const payload: Record<string, unknown> = {
        title: dDraft.title.trim() || null,
        category: dDraft.category.trim() || null,
        visibility: dDraft.visibility,
        is_active: dDraft.is_active,
        expires_at: toIso(dDraft.expires_at),
        scheduled_for: toIso(dDraft.scheduled_for),
      };
      if (detail.kind === 'post') {
        payload.caption = dDraft.caption.trim() || null;
        await epixBts.updatePost(detail.id, payload);
      } else {
        payload.description = dDraft.caption.trim() || null;
        payload.is_published = dDraft.is_active;
        await epixBts.updateAnnouncement(detail.id, payload);
      }
      await load();
      closeDetail();
    } catch (e: any) {
      setDetailError(e?.response?.data?.error || 'Failed to save changes');
    }
    setDetailSaving(false);
  };

  const deleteDetail = async () => {
    if (!detail) return;
    if (!window.confirm('Delete this item permanently? This cannot be undone.')) return;
    setDetailSaving(true);
    setDetailError('');
    try {
      if (detail.kind === 'post') await epixBts.removePost(detail.id);
      else await epixBts.removeAnnouncement(detail.id);
      await load();
      closeDetail();
    } catch (e: any) {
      setDetailError(e?.response?.data?.error || 'Failed to delete');
    }
    setDetailSaving(false);
  };

  const load = useCallback(async () => {
    try {
      const [p, a] = await Promise.all([epixBts.posts(), epixBts.announcements()]);
      setPosts(p.posts || []);
      setAnnouncements(a.announcements || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const submitPost = async () => {
    if (!postMedia.trim()) { setError('Media URL is required'); return; }
    setSaving(true); setError('');
    try {
      await epixBts.createPost({
        title: postTitle.trim() || null,
        media_url: postMedia.trim(),
        media_type: postType,
        category: postCategory.trim() || null,
        is_active: true,
      });
      setPostTitle(''); setPostMedia(''); setPostCategory('');
      setComposing(false);
      load();
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to create post');
    }
    setSaving(false);
  };

  const submitAnnouncement = async () => {
    if (!annTitle.trim()) { setError('Title is required'); return; }
    setSaving(true); setError('');
    try {
      await epixBts.createAnnouncement({
        title: annTitle.trim(),
        description: annDescription.trim() || null,
        tag: annTag.trim() || null,
        cta: annCta.trim() || null,
        is_active: true,
      });
      setAnnTitle(''); setAnnDescription(''); setAnnTag(''); setAnnCta('');
      setComposing(false);
      load();
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to create announcement');
    }
    setSaving(false);
  };

  const inputCls = 'w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark';

  return (
    <EpixPage
      title="BTS & Announcements"
      subtitle="Share behind-the-scenes content and announcements"
      actions={
        <button
          onClick={() => { setComposing(!composing); setError(''); }}
          className="flex items-center gap-1.5 rounded-lg bg-accent-dark px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <Plus className="w-4 h-4" />
          {tab === 'posts' ? 'New Post' : 'New Announcement'}
        </button>
      }
    >
      {/* Tabs */}
      <div className="flex gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 p-1 w-fit">
        {([
          { key: 'posts', label: 'BTS Posts', icon: <Film className="w-4 h-4" /> },
          { key: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
        ] as const).map((t) => (
          <button
            key={t.key}
            onClick={() => { setTab(t.key); setComposing(false); setError(''); }}
            className={`flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.key
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Composer */}
      {composing && (
        <div className="rounded-lg border border-accent-dark/30 bg-white dark:bg-neutral-900 p-5 space-y-3">
          {error && (
            <p className="rounded-lg bg-red-50 dark:bg-red-900/20 px-3 py-2 text-sm text-red-600 dark:text-red-400">{error}</p>
          )}
          {tab === 'posts' ? (
            <>
              <input value={postTitle} onChange={(e) => setPostTitle(e.target.value)}
                placeholder="Post title (optional)" className={inputCls} />
              <input value={postMedia} onChange={(e) => setPostMedia(e.target.value)}
                placeholder="Media URL (image or video link) *" className={inputCls} />
              <div className="flex gap-3">
                <select value={postType} onChange={(e) => setPostType(e.target.value as 'image' | 'video')} className={inputCls}>
                  <option value="image">Image</option>
                  <option value="video">Video</option>
                </select>
                <input value={postCategory} onChange={(e) => setPostCategory(e.target.value)}
                  placeholder="Category (e.g. Wedding, Portrait)" className={inputCls} />
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setComposing(false)}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  Cancel
                </button>
                <button onClick={submitPost} disabled={saving}
                  className="flex items-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  <Send className="w-4 h-4" /> {saving ? 'Publishing...' : 'Publish'}
                </button>
              </div>
            </>
          ) : (
            <>
              <input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement title *" className={inputCls} />
              <textarea value={annDescription} onChange={(e) => setAnnDescription(e.target.value)}
                placeholder="Description" rows={3} className={inputCls} />
              <div className="flex gap-3">
                <input value={annTag} onChange={(e) => setAnnTag(e.target.value)}
                  placeholder="Tag (e.g. Promo, Holiday)" className={inputCls} />
                <input value={annCta} onChange={(e) => setAnnCta(e.target.value)}
                  placeholder="Call to action (e.g. Book now)" className={inputCls} />
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setComposing(false)}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  Cancel
                </button>
                <button onClick={submitAnnouncement} disabled={saving}
                  className="flex items-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  <Send className="w-4 h-4" /> {saving ? 'Publishing...' : 'Publish'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Feed */}
      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading...</div>
      ) : tab === 'posts' ? (
        posts.length === 0 ? (
          <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
            <p className="text-neutral-500 dark:text-neutral-400 text-lg">No BTS posts yet</p>
            <p className="text-neutral-400 text-sm mt-1">Share your first behind-the-scenes moment</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {posts.map((p) => (
              <div
                key={p.id}
                onClick={() => openDetail('post', p.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') openDetail('post', p.id); }}
                className="cursor-pointer overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 transition-shadow hover:shadow-md"
              >
                <div className="relative h-40 bg-neutral-100 dark:bg-neutral-800">
                  {p.media_type === 'image' ? (
                    <img src={p.media_url} alt={p.title || 'BTS'} className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-neutral-400">
                      <Film className="w-8 h-8" />
                    </div>
                  )}
                  {p.category && (
                    <span className="absolute left-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {p.category}
                    </span>
                  )}
                </div>
                <div className="p-3.5">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                    {p.title || 'Untitled post'}
                  </p>
                  <div className="mt-2 flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
                    <span className="flex items-center gap-1"><Eye className="w-3.5 h-3.5" /> {p.views_count || 0}</span>
                    <span className="flex items-center gap-1"><Heart className="w-3.5 h-3.5" /> {p.likes_count || 0}</span>
                    <span className="flex items-center gap-1"><MousePointerClick className="w-3.5 h-3.5" /> {p.clicks_count || 0}</span>
                    <span className="ml-auto">{new Date(p.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : announcements.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
          <p className="text-neutral-500 dark:text-neutral-400 text-lg">No announcements yet</p>
          <p className="text-neutral-400 text-sm mt-1">Publish an announcement to keep clients in the loop</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <div
              key={a.id}
              onClick={() => openDetail('announcement', a.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') openDetail('announcement', a.id); }}
              className="cursor-pointer rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 transition-shadow hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{a.title}</p>
                    {a.tag && (
                      <span className="rounded-md bg-accent-dark/10 px-2 py-0.5 text-[11px] font-semibold text-accent-dark">
                        {a.tag}
                      </span>
                    )}
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      a.is_active
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                        : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                    }`}>
                      {a.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  {a.description && (
                    <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">{a.description}</p>
                  )}
                  <p className="mt-2 text-xs text-neutral-400">
                    {new Date(a.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
                {a.cta && (
                  <span className="flex-shrink-0 rounded-lg border border-accent-dark/30 px-3 py-1.5 text-xs font-semibold text-accent-dark">
                    {a.cta}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Moderation detail */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeDetail}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {detail.kind === 'post' ? 'Moderate post' : 'Moderate announcement'}
                </h2>
                <p className="text-xs text-neutral-400">Changes apply immediately in the user app</p>
              </div>
              <button
                onClick={closeDetail}
                className="rounded-lg px-2 py-1 text-sm text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Close
              </button>
            </div>

            {detailError && (
              <p className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/20 px-3 py-2 text-sm text-red-600 dark:text-red-400">
                {detailError}
              </p>
            )}

            {detailLoading ? (
              <div className="py-10 text-center text-sm text-neutral-400">Loading...</div>
            ) : (
              <div className="mt-4 space-y-3">
                <input
                  value={dDraft.title}
                  onChange={(e) => setDDraft({ ...dDraft, title: e.target.value })}
                  placeholder="Title"
                  className={inputCls}
                />
                <textarea
                  value={dDraft.caption}
                  onChange={(e) => setDDraft({ ...dDraft, caption: e.target.value })}
                  placeholder={detail.kind === 'post' ? 'Caption' : 'Description'}
                  rows={3}
                  className={inputCls}
                />
                <input
                  value={dDraft.category}
                  onChange={(e) => setDDraft({ ...dDraft, category: e.target.value })}
                  placeholder="Category"
                  className={inputCls}
                />

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-500">Visibility</label>
                    <select
                      value={dDraft.visibility}
                      onChange={(e) => setDDraft({ ...dDraft, visibility: e.target.value })}
                      className={inputCls}
                    >
                      <option value="global">Global — every client</option>
                      <option value="assigned_only">Assigned only — linked clients</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-500">Status</label>
                    <select
                      value={dDraft.is_active ? 'active' : 'hidden'}
                      onChange={(e) => setDDraft({ ...dDraft, is_active: e.target.value === 'active' })}
                      className={inputCls}
                    >
                      <option value="active">Published</option>
                      <option value="hidden">Unpublished</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-500">Expires</label>
                    <input
                      type="datetime-local"
                      value={dDraft.expires_at}
                      onChange={(e) => setDDraft({ ...dDraft, expires_at: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-500">Go live at</label>
                    <input
                      type="datetime-local"
                      value={dDraft.scheduled_for}
                      onChange={(e) => setDDraft({ ...dDraft, scheduled_for: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </div>

                {detail.kind === 'post' && (() => {
                  const post = posts.find((p) => p.id === detail.id);
                  if (!post) return null;
                  return (
                    <div className="grid grid-cols-5 gap-2 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800/60">
                      {[
                        ['Views', post.views_count],
                        ['Likes', post.likes_count],
                        ['Clicks', post.clicks_count],
                        ['Comments', post.comments_count],
                        ['Shares', post.shares_count],
                      ].map(([label, value]) => (
                        <div key={String(label)} className="text-center">
                          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{Number(value) || 0}</p>
                          <p className="text-[10px] uppercase tracking-wide text-neutral-400">{label}</p>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    onClick={deleteDetail}
                    disabled={detailSaving}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:hover:bg-red-900/20"
                  >
                    Delete
                  </button>
                  <div className="flex gap-2">
                    <button
                      onClick={closeDetail}
                      className="rounded-lg px-4 py-2 text-sm font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveDetail}
                      disabled={detailSaving || detailLoading}
                      className="rounded-lg bg-accent-dark px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {detailSaving ? 'Saving...' : 'Save changes'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </EpixPage>
  );
};

export default BTSPage;
