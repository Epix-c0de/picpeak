import React, { useState, useEffect } from 'react';
import { EpixPage, EpixStatCard } from '../components/EpixPage';
import { epixPackages } from '../lib/api';
import { Plus, Edit, Trash2, Star, X, Eye, EyeOff } from 'lucide-react';

type PackageItem = {
  id: string;
  name: string;
  price: number;
  sms_included: number;
  storage_limit_gb: number;
  features: string[];
  is_active: boolean;
  description: string | null;
  is_popular: boolean;
  cover_image_url: string | null;
  category: string | null;
  created_at: string;
};

const CATEGORIES = ['Wedding', 'Portrait', 'Corporate', 'Event', 'Maternity', 'Newborn', 'Fashion', 'Custom'];

const PackagesPage: React.FC = () => {
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);

  // Form state
  const [formName, setFormName] = useState('');
  const [formPrice, setFormPrice] = useState(0);
  const [formSms, setFormSms] = useState(50);
  const [formStorage, setFormStorage] = useState(5);
  const [formFeatures, setFormFeatures] = useState('20 edited photos\nOnline gallery');
  const [formDescription, setFormDescription] = useState('');
  const [formPopular, setFormPopular] = useState(false);
  const [formCategory, setFormCategory] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formCoverPreview, setFormCoverPreview] = useState('');

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const loadPackages = async () => {
    try {
      const res = await epixPackages.list();
      setPackages(res.packages || []);
    } catch { /* empty */ }
    setLoading(false);
  };

  useEffect(() => { loadPackages(); }, []);

  const openCreate = () => {
    setEditingPkg(null);
    setFormName(''); setFormPrice(5000); setFormSms(50); setFormStorage(5);
    setFormFeatures('20 edited photos\nOnline gallery');
    setFormDescription(''); setFormPopular(false); setFormCategory('');
    setFormActive(true); setFormCoverPreview('');
    setShowModal(true);
  };

  const openEdit = (pkg: PackageItem) => {
    setEditingPkg(pkg);
    setFormName(pkg.name); setFormPrice(pkg.price);
    setFormSms(pkg.sms_included); setFormStorage(pkg.storage_limit_gb);
    setFormFeatures((pkg.features || []).join('\n'));
    setFormDescription(pkg.description || '');
    setFormPopular(pkg.is_popular || false);
    setFormCategory(pkg.category || '');
    setFormActive(pkg.is_active);
    setFormCoverPreview(pkg.cover_image_url || '');
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!formName.trim()) { showToast('Name is required'); return; }
    setSaving(true);
    try {
      const features = formFeatures.split('\n').map(f => f.trim()).filter(Boolean);
      const payload = {
        name: formName,
        price: formPrice,
        sms_included: formSms,
        storage_limit_gb: formStorage,
        features,
        is_active: formActive,
        description: formDescription || null,
        is_popular: formPopular,
        category: formCategory || null,
        cover_image_url: formCoverPreview || null,
      };

      if (editingPkg) {
        await epixPackages.update(editingPkg.id, payload);
        showToast('Package updated!');
      } else {
        await epixPackages.create(payload);
        showToast('Package created!');
      }
      setShowModal(false);
      loadPackages();
    } catch (e: unknown) {
      showToast('Error: ' + (e instanceof Error ? e.message : 'Unknown error'));
    } finally { setSaving(false); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this package?')) return;
    try { await epixPackages.remove(id); showToast('Package deleted!'); loadPackages(); }
    catch { showToast('Failed to delete'); }
  };

  const toggleActive = async (pkg: PackageItem) => {
    try { await epixPackages.update(pkg.id, { is_active: !pkg.is_active }); loadPackages(); }
    catch { /* empty */ }
  };

  const activePackages = packages.filter(p => p.is_active);
  const totalRevenue = packages.reduce((s, p) => s + p.price, 0);

  return (
    <EpixPage
      title="Packages"
      subtitle="Manage your photography service packages"
      actions={
        <button
          onClick={openCreate}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-accent-dark text-white hover:opacity-90"
        >
          <Plus className="w-4 h-4" /> New Package
        </button>
      }
    >
      {toast && (
        <div className="fixed top-6 right-6 z-50 px-5 py-3 rounded-lg text-sm font-medium bg-white dark:bg-neutral-800 border border-accent-dark/30 text-accent-dark shadow-lg">
          {toast}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <EpixStatCard label="Total Packages" value={packages.length} />
        <EpixStatCard label="Active" value={activePackages.length} accent />
        <EpixStatCard label="Avg Price" value={`KES ${packages.length ? Math.round(totalRevenue / packages.length).toLocaleString() : 0}`} />
        <EpixStatCard label="Categories" value={new Set(packages.map(p => p.category).filter(Boolean)).size} />
      </div>

      {/* Packages Grid */}
      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading packages...</div>
      ) : packages.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
          <div className="text-4xl mb-3">📦</div>
          <p className="text-neutral-500 dark:text-neutral-400 font-medium mb-1">No packages yet</p>
          <p className="text-neutral-400 text-sm mb-4">Create your first package to start receiving bookings</p>
          <button
            onClick={openCreate}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-accent-dark text-white hover:opacity-90"
          >
            Create Package
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {packages.map(pkg => (
            <div
              key={pkg.id}
              className={`rounded-lg border overflow-hidden transition-all ${
                pkg.is_popular
                  ? 'border-accent-dark shadow-lg shadow-accent-dark/10'
                  : 'border-neutral-200 dark:border-neutral-700'
              } bg-white dark:bg-neutral-900`}
            >
              {pkg.is_popular && (
                <div className="px-4 py-1.5 text-xs font-bold text-center bg-accent-dark text-white">
                  ⭐ Most Popular
                </div>
              )}
              {pkg.cover_image_url && (
                <div className="h-32 overflow-hidden">
                  <img src={pkg.cover_image_url} className="w-full h-full object-cover" alt={pkg.name} />
                </div>
              )}
              <div className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-neutral-900 dark:text-neutral-100">{pkg.name}</h3>
                    {pkg.category && (
                      <span className="text-xs px-2 py-0.5 rounded mt-1 inline-block bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400">
                        {pkg.category}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => toggleActive(pkg)}
                      className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      title={pkg.is_active ? 'Active' : 'Inactive'}
                    >
                      {pkg.is_active ? <Eye className="w-3.5 h-3.5 text-green-500" /> : <EyeOff className="w-3.5 h-3.5 text-red-500" />}
                    </button>
                    <button onClick={() => openEdit(pkg)} className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800">
                      <Edit className="w-3.5 h-3.5 text-neutral-400" />
                    </button>
                    <button onClick={() => handleDelete(pkg.id)} className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800">
                      <Trash2 className="w-3.5 h-3.5 text-red-400" />
                    </button>
                  </div>
                </div>

                <p className="text-2xl font-bold text-accent-dark mb-2">KES {pkg.price.toLocaleString()}</p>

                {pkg.description && (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-3">{pkg.description}</p>
                )}

                <div className="space-y-1 mb-3">
                  {(pkg.features || []).slice(0, 4).map((f, i) => (
                    <div key={i} className="flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-300">
                      <span className="text-green-500">✓</span> {f}
                    </div>
                  ))}
                  {(pkg.features || []).length > 4 && (
                    <p className="text-xs text-neutral-400">+{(pkg.features || []).length - 4} more features</p>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs text-neutral-400">
                  <span>{pkg.sms_included} SMS</span>
                  <span>{pkg.storage_limit_gb}GB storage</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setShowModal(false)}>
          <div
            className="w-full max-w-lg rounded-xl p-6 border border-neutral-200 dark:border-neutral-700 max-h-[90vh] overflow-y-auto bg-white dark:bg-neutral-900"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                {editingPkg ? 'Edit Package' : 'New Package'}
              </h3>
              <button onClick={() => setShowModal(false)} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">Package Name *</label>
                <input
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  placeholder="e.g., Wedding Gold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">Price (KES) *</label>
                  <input
                    type="number"
                    value={formPrice || ''}
                    onChange={e => setFormPrice(parseFloat(e.target.value) || 0)}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={e => setFormCategory(e.target.value)}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  >
                    <option value="">None</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">SMS Credits</label>
                  <input
                    type="number"
                    value={formSms || ''}
                    onChange={e => setFormSms(parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">Storage (GB)</label>
                  <input
                    type="number"
                    value={formStorage || ''}
                    onChange={e => setFormStorage(parseFloat(e.target.value) || 0)}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">Description</label>
                <input
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  placeholder="Short description for clients"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">Features (one per line)</label>
                <textarea
                  value={formFeatures}
                  onChange={e => setFormFeatures(e.target.value)}
                  rows={4}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark resize-none"
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800">
                <span className="text-sm text-neutral-700 dark:text-neutral-300">Mark as Most Popular</span>
                <button
                  onClick={() => setFormPopular(!formPopular)}
                  className={`w-10 h-5 rounded-full transition-colors relative ${formPopular ? 'bg-accent-dark' : 'bg-neutral-300 dark:bg-neutral-600'}`}
                >
                  <div className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-all ${formPopular ? 'left-5' : 'left-0.5'}`} />
                </button>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800">
                <span className="text-sm text-neutral-700 dark:text-neutral-300">Active</span>
                <button
                  onClick={() => setFormActive(!formActive)}
                  className={`w-10 h-5 rounded-full transition-colors relative ${formActive ? 'bg-green-500' : 'bg-neutral-300 dark:bg-neutral-600'}`}
                >
                  <div className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-all ${formActive ? 'left-5' : 'left-0.5'}`} />
                </button>
              </div>
            </div>

            <div className="mt-5">
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full py-2.5 rounded-lg text-sm font-semibold bg-accent-dark text-white hover:opacity-90 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editingPkg ? 'Update Package' : 'Create Package'}
              </button>
            </div>
          </div>
        </div>
      )}
    </EpixPage>
  );
};

export default PackagesPage;
