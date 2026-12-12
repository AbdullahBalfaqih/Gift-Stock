'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useWallet, SETTLEMENT_CHAIN_NAME } from '@/lib/wallet';
import { shortAddr } from '@/lib/api';
import { disconnectAppKit } from '@/lib/appkit-cdn';
import {
  User,
  Image as ImageIcon,
  Wallet as WalletIcon,
  Clipboard,
  UploadSimple,
  X as CloseIcon,
} from '@phosphor-icons/react';

const IMG_MANAGER_1 = 'https://api.builder.io/api/v1/image/assets/TEMP/a05e749e20a1e383b57e0e6712d9bd7cce55e9aa?width=66';
const IMG_MANAGER_2 = 'https://api.builder.io/api/v1/image/assets/TEMP/294a8b5101f75ffe7a28c40c2115475fdd8359b5?width=66';
const IMG_MANAGER_3 = 'https://api.builder.io/api/v1/image/assets/TEMP/ba6042e90f223f9a85bd864dce43c899e57f744c?width=66';

const svgToDataUri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

const BLUE_CARTOON_AVATARS = [
  {
    id: 'blue-leo',
    label: 'Leo',
    src: svgToDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#EBF3FF"/><path d="M18 76 C18 60 28 54 40 54 C52 54 62 60 62 76 Z" fill="#0063F2"/><path d="M35 50 H45 V57 C45 59 43 61 40 61 C37 61 35 59 35 57 Z" fill="#BFDBFE"/><circle cx="40" cy="37" r="14" fill="#DBEAFE"/><path d="M26 35 C26 23 33 18 41 18 C50 18 55 24 54 34 C51 28 45 26 37 28 C31 29 28 32 26 35 Z" fill="#0044B3"/><circle cx="35" cy="37" r="2" fill="#0A2A66"/><circle cx="45" cy="37" r="2" fill="#0A2A66"/><path d="M36 43 Q40 46.5 44 43" fill="none" stroke="#0A2A66" stroke-width="2" stroke-linecap="round"/></svg>`),
  },
  {
    id: 'blue-maya',
    label: 'Maya',
    src: svgToDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#EBF3FF"/><path d="M22 46 C22 25 29 18 40 18 C51 18 58 25 58 46 C58 52 55 56 52 58 H28 C25 56 22 52 22 46 Z" fill="#0044B3"/><path d="M18 76 C18 60 28 54 40 54 C52 54 62 60 62 76 Z" fill="#0063F2"/><circle cx="40" cy="38" r="13.5" fill="#DBEAFE"/><path d="M27 33 C31 27 44 25 53 33 C51 25 46 21 40 21 C34 21 29 25 27 33 Z" fill="#0044B3"/><circle cx="35" cy="38.5" r="2" fill="#0A2A66"/><circle cx="45" cy="38.5" r="2" fill="#0A2A66"/><path d="M36.5 44 Q40 47 43.5 44" fill="none" stroke="#0A2A66" stroke-width="2" stroke-linecap="round"/></svg>`),
  },
  {
    id: 'blue-omar',
    label: 'Omar',
    src: svgToDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#EBF3FF"/><path d="M18 76 C18 60 28 54 40 54 C52 54 62 60 62 76 Z" fill="#1D4ED8"/><circle cx="40" cy="39" r="14" fill="#DBEAFE"/><path d="M25 32 C25 22 32 17 40 17 C48 17 55 22 55 32 Z" fill="#0063F2"/><path d="M24 31 H58 C60 31 61 33 59 34 H24 Z" fill="#0044B3"/><rect x="29" y="36" width="9" height="6.5" rx="2.5" fill="none" stroke="#0A2A66" stroke-width="2"/><rect x="42" y="36" width="9" height="6.5" rx="2.5" fill="none" stroke="#0A2A66" stroke-width="2"/><path d="M38 39 H42" stroke="#0A2A66" stroke-width="2"/><path d="M36 46 Q40 49 44 46" fill="none" stroke="#0A2A66" stroke-width="2" stroke-linecap="round"/></svg>`),
  },
  {
    id: 'blue-nora',
    label: 'Nora',
    src: svgToDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#EBF3FF"/><circle cx="53" cy="24" r="7.5" fill="#0044B3"/><path d="M18 76 C18 60 28 54 40 54 C52 54 62 60 62 76 Z" fill="#3B82F6"/><circle cx="40" cy="38" r="14" fill="#DBEAFE"/><path d="M26 35 C26 24 33 19 40 19 C48 19 54 24 54 35 C49 29 44 27 40 27 C35 27 30 29 26 35 Z" fill="#0044B3"/><circle cx="35" cy="38" r="2" fill="#0A2A66"/><circle cx="45" cy="38" r="2" fill="#0A2A66"/><path d="M36.5 44 Q40 47.5 43.5 44" fill="none" stroke="#0A2A66" stroke-width="2" stroke-linecap="round"/></svg>`),
  },
];

interface MemberItem {
  id: string;
  name: string;
  wallet: string;
  avatar: string;
}

const DEFAULT_MEMBERS: MemberItem[] = [
  { id: 'm1', name: 'Marcus', wallet: '0x71C...3A9', avatar: IMG_MANAGER_1 },
  { id: 'm2', name: 'Elena', wallet: '0x82D...9B1', avatar: IMG_MANAGER_2 },
  { id: 'm3', name: 'Sophia', wallet: '0x44F...1C8', avatar: IMG_MANAGER_3 },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, address, authed, disconnect } = useWallet();

  const [members, setMembers] = useState<MemberItem[]>(DEFAULT_MEMBERS);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberWallet, setMemberWallet] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState<string>(BLUE_CARTOON_AVATARS[0].src);
  const [customPhoto, setCustomPhoto] = useState<string | null>(null);
  const [memberToast, setMemberToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('stockgifts_members');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMembers(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleCustomPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomPhoto(reader.result);
        setSelectedAvatar(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteWallet = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setMemberWallet(text.trim());
    } catch {
      // clipboard permission denied
    }
  };

  const handleAddMemberSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !memberWallet.trim()) return;

    const newMember: MemberItem = {
      id: `m-${Date.now()}`,
      name: memberName.trim(),
      wallet: memberWallet.trim(),
      avatar: customPhoto || selectedAvatar || BLUE_CARTOON_AVATARS[0].src,
    };

    const updated = [newMember, ...members];
    setMembers(updated);
    try {
      localStorage.setItem('stockgifts_members', JSON.stringify(updated));
    } catch {
      // ignore
    }

    setAddMemberOpen(false);
    setMemberName('');
    setMemberWallet('');
    setCustomPhoto(null);
    setSelectedAvatar(BLUE_CARTOON_AVATARS[0].src);
    setMemberToast(`Added ${newMember.name} to your circle`);
    setTimeout(() => setMemberToast(null), 4000);
  };

  const visibleMembers = members.slice(0, 3);
  const extraCount = 6 + Math.max(0, members.length - DEFAULT_MEMBERS.length);

  return (
    <div className="client-dash-root">
      {/* Sidebar */}
      <aside className="client-dash-sidebar">
        <Link href="/" className="client-dash-logo" title="StockGifts">
          <span>SG</span>
        </Link>

        <div className="client-dash-side-nav">
          <Link href="/gifts" className={`side-icon-btn ${pathname === '/gifts' ? 'active' : ''}`} title="Home / Dashboard">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M4.5 9.75H10.5M1.875 6L7.5 1.875L13.125 6V11.625C13.125 12.0228 12.967 12.4044 12.6857 12.6857C12.4044 12.967 12.0228 13.125 11.625 13.125H3.375C2.97718 13.125 2.59564 12.967 2.31434 12.6857C2.03304 12.4044 1.875 12.0228 1.875 11.625V6Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor" />
            </svg>
          </Link>
          <Link href="/stocks" className={`side-icon-btn ${pathname.startsWith('/stocks') ? 'active' : ''}`} title="Stocks / Base Equities">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M1.5 12.5H13.5M2.5 9.5L5.5 6.5L8.5 8.5L12.5 3.5M12.5 3.5H9.5M12.5 3.5V6.5" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
            </svg>
          </Link>
          <Link href="/assets" className={`side-icon-btn ${pathname.startsWith('/assets') ? 'active' : ''}`} title="Folders / Assets">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M2.25 3.75C2.25 3.35218 2.40804 2.97064 2.68934 2.68934C2.97064 2.40804 3.35218 2.25 3.75 2.25H6.75L8.25 3.75H11.25C11.6478 3.75 12.0294 3.90804 12.3107 4.18934C12.592 4.47064 12.75 4.85218 12.75 5.25V10.5C12.75 10.8978 12.592 11.2794 12.3107 11.5607C12.0294 11.842 11.6478 12 11.25 12H3.75C3.35218 12 2.97064 11.842 2.68934 11.5607C2.40804 11.2794 2.25 10.8978 2.25 10.5V3.75Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor" />
            </svg>
          </Link>
          <Link href="/clubs" className={`side-icon-btn ${pathname.startsWith('/clubs') ? 'active' : ''}`} title="Documents / Clubs">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M7.5 2.25H3.75V12C3.75 12.1989 3.82902 12.3897 3.96967 12.5303C4.11032 12.671 4.30109 12.75 4.5 12.75H10.5C10.6989 12.75 10.8897 12.671 11.0303 12.5303C11.171 12.3897 11.25 12.1989 11.25 12V6.75M7.5 2.25H8.25L11.25 6V6.75M7.5 2.25V6.75H11.25" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor" />
            </svg>
          </Link>
          <Link href="/campaigns" className={`side-icon-btn ${pathname.startsWith('/campaigns') ? 'active' : ''}`} title="Chat / Campaigns">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M4.5 5.25H10.5M4.5 7.5H8.25M2.25 12.75V3.75C2.25 3.35218 2.40804 2.97064 2.68934 2.68934C2.97064 2.40804 3.35218 2.25 3.75 2.25H11.25C11.6478 2.25 12.0294 2.40804 12.3107 2.68934C12.592 2.97064 12.75 3.35218 12.75 3.75V9C12.75 9.39782 12.592 9.77936 12.3107 10.0607C12.0294 10.342 11.6478 10.5 11.25 10.5H5.25L2.25 12.75Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor" />
            </svg>
          </Link>
          <button className="side-icon-btn" title="Settings">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M6 2.25L6.75 1.5H8.25L9 3L10.5 3.75L12 3.525L13.05 5.025L12.3 6.525V8.025L13.05 9.525L12 11.025L10.5 10.8L9 11.55L8.25 13.05H6.75L6 11.55L4.5 10.8L3 11.025L1.95 9.525L2.7 8.025V6.525L1.95 5.025L3 3.525L4.5 3.75L6 2.25Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor" />
              <circle cx="7.5" cy="7.5" r="1.875" strokeWidth="1.2" stroke="currentColor" />
            </svg>
          </button>
        </div>

        <div className="client-dash-side-bottom">
          <button className="side-icon-btn" onClick={() => router.push('/gifts')} title="Help & Support">
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M2.25 7.5V9V10.5L3 11.25H4.5V7.5H2.25ZM2.25 7.5V6.75C2.25 5.35761 2.80312 4.02226 3.78769 3.03769C4.77226 2.05312 6.10761 1.5 7.5 1.5C8.89239 1.5 10.2277 2.05312 11.2123 3.03769C12.1969 4.02226 12.75 5.35761 12.75 6.75V7.5M12.75 7.5V9.75C12.75 12 11.25 12.75 9 12.75M12.75 7.5H10.5V11.25H12" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor" />
            </svg>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="client-dash-main">
        {/* Top Header */}
        <header className="client-dash-header">
          {/* Navigation Tabs */}
          <div className="client-dash-tabs">
            <Link href="/gifts" className={`dash-tab ${pathname === '/gifts' ? 'active' : ''}`}>
              <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                <path d="M3 2.25H5.25C5.66421 2.25 6 2.58579 6 3V5.25C6 5.66421 5.66421 6 5.25 6H3C2.58579 6 2.25 5.66421 2.25 5.25V3C2.25 2.58579 2.58579 2.25 3 2.25Z" strokeWidth="1.2" stroke="currentColor" />
                <path d="M9.75 2.25H12C12.4142 2.25 12.75 2.58579 12.75 3V5.25C12.75 5.66421 12.4142 6 12 6H9.75C9.33579 6 9 5.66421 9 5.25V3C9 2.58579 9.33579 2.25 9.75 2.25Z" strokeWidth="1.2" stroke="currentColor" />
                <path d="M3 9H5.25C5.66421 9 6 9.33579 6 9.75V12C6 12.4142 5.66421 12.75 5.25 12.75H3C2.58579 12.75 2.25 12.4142 2.25 12V9.75C2.25 9.33579 2.58579 9 3 9Z" strokeWidth="1.2" stroke="currentColor" />
                <path d="M9.75 9H12C12.4142 9 12.75 9.33579 12.75 9.75V12C12.75 12.4142 12.4142 12.75 12 12.75H9.75C9.33579 12.75 9 12.4142 9 12V9.75C9 9.33579 9.33579 9 9.75 9Z" strokeWidth="1.2" stroke="currentColor" />
              </svg>
              <span>Dashboard</span>
            </Link>

            <Link href="/stocks" className={`dash-tab ${pathname.startsWith('/stocks') ? 'active' : ''}`}>
              <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                <path d="M1.5 12.5H13.5M2.5 9.5L5.5 6.5L8.5 8.5L12.5 3.5M12.5 3.5H9.5M12.5 3.5V6.5" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
              </svg>
              <span>Stocks</span>
            </Link>

            <Link href="/assets" className={`dash-tab ${pathname.startsWith('/assets') ? 'active' : ''}`}>
              <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                <path d="M3.375 3H11.625C12.4534 3 13.125 3.67157 13.125 4.5V10.5C13.125 11.3284 12.4534 12 11.625 12H3.375C2.54657 12 1.875 11.3284 1.875 10.5V4.5C1.875 3.67157 2.54657 3 3.375 3Z" strokeWidth="1.2" stroke="currentColor" />
                <path d="M13.125 6H9.375V9H13.125" strokeWidth="1.2" stroke="currentColor" />
              </svg>
              <span>Assets</span>
            </Link>

            <Link href="/clubs" className={`dash-tab ${pathname.startsWith('/clubs') ? 'active' : ''}`}>
              <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                <path d="M3 12.75V9M3 9V3C6 0 9 6 12 3V9C9 12 6 6 3 9Z" strokeWidth="1.2" stroke="currentColor" />
              </svg>
              <span>Clubs</span>
            </Link>

            <Link href="/campaigns" className={`dash-tab ${pathname.startsWith('/campaigns') ? 'active' : ''}`}>
              <span>Campaigns</span>
            </Link>

            <Link href="/transfer" suppressHydrationWarning className={`dash-tab ${pathname.startsWith('/transfer') ? 'active' : ''}`}>
              <span>3D Transfer</span>
            </Link>
          </div>

          {/* Center: Members */}
          <div className="client-dash-members">
            <div className="member-stack">
              {visibleMembers.map((m) => (
                <img key={m.id} src={m.avatar} alt={m.name} title={`${m.name} (${m.wallet})`} className="avatar" />
              ))}
              <span className="avatar-more">+{extraCount}</span>
            </div>
            <button
              type="button"
              onClick={() => setAddMemberOpen(true)}
              className="dash-pill-btn"
              style={{ border: 'none', cursor: 'pointer' }}
            >
              <svg width="13" height="13" viewBox="0 0 15 15" fill="none">
                <path d="M3 7.5H7.5M7.5 7.5H12M7.5 7.5V3M7.5 7.5V12" strokeWidth="1.2" strokeLinecap="round" stroke="#151519" />
              </svg>
              <span>Add Member</span>
            </button>
          </div>

          {/* Right Actions */}
          <div className="client-dash-actions">
            <span className="badge blue" style={{ fontSize: 10, padding: '4px 8px', borderRadius: 12 }}>● {SETTLEMENT_CHAIN_NAME}</span>
            <Link href="/notifications" className="round-btn" title="Notifications">
              <svg width="14" height="14" viewBox="0 0 15 15" fill="none">
                <path d="M5.25 12C6 13.5 9 13.5 9.75 12M2.25 10.5H12.75L11.25 8.25V6C11.25 5.00544 10.8549 4.05161 10.1517 3.34835C9.44839 2.64509 8.49456 2.25 7.5 2.25C6.50544 2.25 5.55161 2.64509 4.84835 3.34835C4.14509 4.05161 3.75 5.00544 3.75 6V8.25L2.25 10.5Z" strokeWidth="1.2" strokeLinecap="round" stroke="#151519" />
                <circle cx="11.25" cy="3" r="1.5" fill="#0063F2" />
              </svg>
            </Link>

            {authed || address ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="dash-pill-btn" style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                  {shortAddr(address ?? user?.address ?? '')}
                </span>
                <button
                  onClick={async () => { await disconnectAppKit(); await disconnect(); router.push('/'); }}
                  className="round-btn"
                  title="Disconnect"
                  style={{ color: '#ff4d4f' }}
                >
                  ✕
                </button>
              </div>
            ) : (
              <Link href="/" className="dash-tab active">
                Connect
              </Link>
            )}
          </div>
        </header>

        {/* Page content */}
        <main className="client-dash-body">{children}</main>
      </div>

      {/* Toast */}
      {memberToast && (
        <div className="action-success-toast">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" stroke="#0063F2" strokeWidth="2" fill="#EBF3FF" />
            <path d="M8 12L11 15L16 9" stroke="#0063F2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{memberToast}</span>
          <button onClick={() => setMemberToast(null)} className="toast-close-btn">✕</button>
        </div>
      )}

      {/* Add Member Modal */}
      {addMemberOpen && (
        <div className="member-modal-backdrop" onClick={() => setAddMemberOpen(false)}>
          <div className="member-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <div>
                <h2>Add member</h2>
                <p>Save a recipient to your StockGifts circle</p>
              </div>
              <button
                type="button"
                onClick={() => setAddMemberOpen(false)}
                className="member-modal-close"
                aria-label="Close"
              >
                <CloseIcon size={14} weight="bold" />
              </button>
            </div>

            <form onSubmit={handleAddMemberSubmit} className="member-modal-form">
              {/* Name */}
              <div className="inline-input-group">
                <label className="inline-field-label">
                  <User size={15} weight="fill" color="#0063F2" className="inline-label-icon" />
                  <span>Member name</span>
                </label>
                <input
                  type="text"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="e.g. Alex Morgan"
                  required
                  className="inline-text-field"
                />
              </div>

              {/* Avatar Picker (4 Blue cartoon avatars + custom upload) */}
              <div className="inline-input-group">
                <div className="member-avatar-label-row">
                  <label className="inline-field-label">
                    <ImageIcon size={15} weight="fill" color="#0063F2" className="inline-label-icon" />
                    <span>Avatar <span className="optional-tag">(optional)</span></span>
                  </label>
                  <label className="member-upload-link">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCustomPhotoUpload}
                      style={{ display: 'none' }}
                    />
                    <UploadSimple size={13} weight="bold" />
                    <span>{customPhoto ? 'Change photo' : 'Upload photo'}</span>
                  </label>
                </div>

                <div className="member-avatar-grid">
                  {BLUE_CARTOON_AVATARS.map((av) => {
                    const isActive = !customPhoto && selectedAvatar === av.src;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => {
                          setCustomPhoto(null);
                          setSelectedAvatar(av.src);
                        }}
                        className={`member-avatar-choice ${isActive ? 'active' : ''}`}
                        title={av.label}
                      >
                        <img src={av.src} alt={av.label} />
                        <span>{av.label}</span>
                      </button>
                    );
                  })}
                </div>

                {customPhoto && (
                  <div className="member-custom-preview">
                    <img src={customPhoto} alt="Custom avatar" />
                    <span>Custom photo selected</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomPhoto(null);
                        setSelectedAvatar(BLUE_CARTOON_AVATARS[0].src);
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {/* Wallet */}
              <div className="inline-input-group">
                <label className="inline-field-label">
                  <WalletIcon size={15} weight="fill" color="#0063F2" className="inline-label-icon" />
                  <span>Wallet address</span>
                </label>
                <div className="inline-input-with-action">
                  <input
                    type="text"
                    value={memberWallet}
                    onChange={(e) => setMemberWallet(e.target.value)}
                    placeholder="0x... or name.eth"
                    required
                    className="inline-text-field inline-address-field"
                  />
                  <button
                    type="button"
                    onClick={handlePasteWallet}
                    className="inline-paste-icon-btn"
                    title="Paste address"
                    aria-label="Paste address"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                      <rect x="8" y="5" width="11" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                      <path d="M16 5V4C16 2.9 15.1 2 14 2H6.5C5.12 2 4 3.12 4 4.5V16C4 17.1 4.9 18 6 18H8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      <path d="M11.5 10.5H15.5M11.5 14H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Actions */}
              <div className="member-modal-actions">
                <button
                  type="button"
                  onClick={() => setAddMemberOpen(false)}
                  className="member-cancel-btn"
                >
                  Cancel
                </button>
                <button type="submit" className="dash-pill-btn blue-accent member-submit-btn">
                  <span>+ Add Member</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}