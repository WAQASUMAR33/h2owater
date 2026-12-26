'use client';

import {
  Droplets,
  Factory,
  FlaskConical,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Box, Typography, Divider } from '@mui/material';
import { LoginFormFields } from './login-shell';
import { useAuthLogin, useSessionGuard } from './use-login';
import { COMPANY, POWERED_BY } from '@/lib/brand-theme';
import { useBranding } from '@/app/providers/branding-provider';

const BUBBLES = [
  { size: 18, left: '6%', duration: '11s', delay: '0s', opacity: 0.25 },
  { size: 32, left: '16%', duration: '15s', delay: '2s', opacity: 0.18 },
  { size: 14, left: '28%', duration: '9.5s', delay: '4s', opacity: 0.28 },
  { size: 42, left: '39%', duration: '18s', delay: '1s', opacity: 0.14 },
  { size: 22, left: '52%', duration: '12.5s', delay: '3s', opacity: 0.22 },
  { size: 28, left: '66%', duration: '14s', delay: '0.5s', opacity: 0.2 },
  { size: 16, left: '78%', duration: '10.5s', delay: '5s', opacity: 0.26 },
  { size: 36, left: '89%', duration: '16.5s', delay: '2.5s', opacity: 0.16 },
  { size: 20, left: '94%', duration: '13s', delay: '6s', opacity: 0.2 },
];

const FEATURE_PILLS = [
  { icon: Factory, label: 'Production & Bottling' },
  { icon: FlaskConical, label: 'Raw Material Formulas' },
  { icon: TrendingUp, label: 'Sales & Live Ledger' },
];

export default function LandingLogin() {
  useSessionGuard();
  const auth = useAuthLogin();
  const { branding } = useBranding();

  return (
    <>
      <style jsx global>{`
        @keyframes h2oBubbleRise {
          0% {
            transform: translateY(0) translateX(0) scale(0.85);
            opacity: 0;
          }
          15% {
            opacity: var(--bubble-opacity, 0.22);
          }
          50% {
            transform: translateY(-55vh) translateX(14px) scale(1.05);
          }
          85% {
            opacity: var(--bubble-opacity, 0.22);
          }
          100% {
            transform: translateY(-115vh) translateX(-12px) scale(1.15);
            opacity: 0;
          }
        }

        @keyframes h2oWaveDrift {
          0% {
            transform: translateX(0);
          }
          50% {
            transform: translateX(-25%);
          }
          100% {
            transform: translateX(0);
          }
        }

        @keyframes h2oWaveDriftReverse {
          0% {
            transform: translateX(-25%);
          }
          50% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-25%);
          }
        }

        @keyframes h2oFloat {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-8px);
          }
        }

        @keyframes h2oPulseRing {
          0% {
            transform: scale(0.95);
            opacity: 0.55;
          }
          70% {
            transform: scale(1.38);
            opacity: 0;
          }
          100% {
            transform: scale(1.38);
            opacity: 0;
          }
        }

        @keyframes h2oFadeUp {
          0% {
            opacity: 0;
            transform: translateY(20px);
          }
          100% {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes h2oOrbGlow {
          0%, 100% {
            transform: scale(1) translate(0, 0);
            opacity: 0.38;
          }
          50% {
            transform: scale(1.14) translate(16px, -12px);
            opacity: 0.56;
          }
        }

        .h2o-bubble {
          position: absolute;
          bottom: -60px;
          border-radius: 9999px !important;
          background: radial-gradient(
            circle at 30% 30%,
            rgba(255, 255, 255, 0.85),
            rgba(125, 211, 252, 0.25) 55%,
            rgba(14, 165, 233, 0.08) 100%
          );
          border: 1px solid rgba(186, 230, 253, 0.45);
          box-shadow: inset 0 0 8px rgba(255, 255, 255, 0.45);
          pointer-events: none;
          animation: h2oBubbleRise linear infinite;
        }
      `}</style>

      <Box
        sx={{
          position: 'relative',
          minHeight: '100vh',
          width: '100%',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background:
            'radial-gradient(circle at 18% 18%, #0C4A6E 0%, #072A54 42%, #03152E 100%)',
          px: { xs: 2, sm: 3, md: 5 },
          py: { xs: 4, md: 5 },
        }}
      >
        {/* Soft Ambient Aqua Light Orbs */}
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            top: '-12%',
            left: '-8%',
            width: { xs: 280, md: 520 },
            height: { xs: 280, md: 520 },
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(56,189,248,0.42) 0%, rgba(14,165,233,0) 70%)',
            filter: 'blur(40px)',
            animation: 'h2oOrbGlow 9s ease-in-out infinite',
            pointerEvents: 'none',
          }}
        />
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            bottom: '5%',
            right: '-6%',
            width: { xs: 260, md: 480 },
            height: { xs: 260, md: 480 },
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(34,211,238,0.34) 0%, rgba(2,132,199,0) 70%)',
            filter: 'blur(48px)',
            animation: 'h2oOrbGlow 11s ease-in-out infinite reverse',
            pointerEvents: 'none',
          }}
        />

        {/* Rising Animated Water Bubbles */}
        <Box aria-hidden="true" sx={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
          {BUBBLES.map((b, idx) => (
            <span
              key={idx}
              className="h2o-bubble"
              style={{
                width: b.size,
                height: b.size,
                left: b.left,
                animationDuration: b.duration,
                animationDelay: b.delay,
                ['--bubble-opacity']: b.opacity,
              }}
            />
          ))}
        </Box>

        {/* Animated Layered Ocean Waves at Bottom */}
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: { xs: 110, md: 165 },
            overflow: 'hidden',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        >
          <svg
            viewBox="0 0 1440 220"
            preserveAspectRatio="none"
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              width: '200%',
              height: '100%',
              animation: 'h2oWaveDrift 16s ease-in-out infinite',
            }}
          >
            <path
              fill="rgba(56, 189, 248, 0.14)"
              d="M0,120 C240,190 480,50 720,120 C960,190 1200,50 1440,120 L1440,220 L0,220 Z"
            />
          </svg>
          <svg
            viewBox="0 0 1440 220"
            preserveAspectRatio="none"
            style={{
              position: 'absolute',
              bottom: -6,
              left: 0,
              width: '200%',
              height: '88%',
              animation: 'h2oWaveDriftReverse 12s ease-in-out infinite',
            }}
          >
            <path
              fill="rgba(14, 165, 233, 0.18)"
              d="M0,140 C300,70 600,200 900,130 C1150,70 1320,160 1440,130 L1440,220 L0,220 Z"
            />
          </svg>
        </Box>

        {/* Main Split Container */}
        <Box
          sx={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            maxWidth: 1060,
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1.1fr 0.95fr' },
            gap: { xs: 3.5, md: 5 },
            alignItems: 'center',
          }}
        >
          {/* Left Hero Brand Showcase */}
          <Box
            sx={{
              color: '#FFFFFF',
              textAlign: { xs: 'center', md: 'left' },
              animation: 'h2oFadeUp 0.7s ease-out both',
            }}
          >
            {/* Floating Emblem with Pulsing Ripple Ring */}
            <Box
              sx={{
                position: 'relative',
                width: 78,
                height: 78,
                mx: { xs: 'auto', md: 0 },
                mb: 3,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: 'h2oFloat 4.2s ease-in-out infinite',
              }}
            >
              <Box
                aria-hidden="true"
                sx={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '24px',
                  border: '2px solid rgba(56, 189, 248, 0.65)',
                  animation: 'h2oPulseRing 3s ease-out infinite',
                }}
              />
              <Box
                sx={{
                  width: 74,
                  height: 74,
                  borderRadius: '22px',
                  background: branding?.logo_url
                    ? '#FFFFFF'
                    : 'linear-gradient(135deg, #38BDF8 0%, #0284C7 55%, #0369A1 100%)',
                  border: '1px solid rgba(186, 230, 253, 0.55)',
                  boxShadow: '0 14px 36px rgba(14, 165, 233, 0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  p: branding?.logo_url ? 1 : 0,
                }}
              >
                {branding?.logo_url ? (
                  <Box
                    component="img"
                    src={branding.logo_url}
                    alt={branding.title}
                    sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <Droplets size={38} color="#FFFFFF" strokeWidth={2} />
                )}
              </Box>
            </Box>

            {/* Live Badge */}
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 1,
                px: 1.75,
                py: 0.6,
                mb: 2,
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(125, 211, 252, 0.35)',
                backdropFilter: 'blur(8px)',
              }}
            >
              <Sparkles size={14} color="#7DD3FC" />
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#BAE6FD',
                }}
              >
                Pure Drinking Water · ERP Portal
              </Typography>
            </Box>

            <Typography
              variant="h1"
              sx={{
                fontSize: { xs: '2rem', sm: '2.5rem', md: '3rem' },
                fontWeight: 900,
                lineHeight: 1.12,
                letterSpacing: '-0.02em',
                background: 'linear-gradient(135deg, #FFFFFF 0%, #E0F2FE 55%, #7DD3FC 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                mb: 1,
              }}
            >
              {branding?.title || COMPANY.name}
            </Typography>

            {(branding?.title_urdu || COMPANY.nameUr) && (
              <Typography
                className="nastaliq-text"
                sx={{
                  color: '#BAE6FD',
                  fontSize: { xs: '1.25rem', md: '1.45rem' },
                  fontWeight: 700,
                  mb: 1.75,
                  direction: 'rtl',
                  display: 'inline-block',
                }}
              >
                {branding?.title_urdu || COMPANY.nameUr}
              </Typography>
            )}

            <Typography
              sx={{
                color: '#CBD5E1',
                fontSize: { xs: '0.9rem', md: '1rem' },
                lineHeight: 1.65,
                maxWidth: 460,
                mx: { xs: 'auto', md: 0 },
                mb: 3,
              }}
            >
              {branding?.subtitle || COMPANY.nameSub} — streamline raw material inventory,
              bottle production formulas, distribution sales, and real-time financial ledgers.
            </Typography>

            {/* Animated Glass Feature Pills */}
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 1.25,
                justifyContent: { xs: 'center', md: 'flex-start' },
                mb: 3,
              }}
            >
              {FEATURE_PILLS.map((pill) => {
                const Icon = pill.icon;
                return (
                  <Box
                    key={pill.label}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 1,
                      px: 1.75,
                      py: 0.9,
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.07)',
                      border: '1px solid rgba(186, 230, 253, 0.2)',
                      backdropFilter: 'blur(10px)',
                      color: '#E0F2FE',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      transition: 'transform 0.2s ease, background 0.2s ease',
                      '&:hover': {
                        transform: 'translateY(-2px)',
                        background: 'rgba(56, 189, 248, 0.16)',
                      },
                    }}
                  >
                    <Icon size={15} color="#38BDF8" />
                    <span>{pill.label}</span>
                  </Box>
                );
              })}
            </Box>

            {/* Optional Address & Phone */}
            {(branding?.address || COMPANY.address || branding?.phones?.length > 0 || COMPANY.phones.length > 0) && (
              <Box
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 2,
                  justifyContent: { xs: 'center', md: 'flex-start' },
                  color: '#94A3B8',
                  fontSize: '0.8rem',
                }}
              >
                {(branding?.address || COMPANY.address) && (
                  <Typography sx={{ fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 0.75, color: '#BAE6FD' }}>
                    <MapPin size={14} /> {branding?.address || COMPANY.address}
                  </Typography>
                )}
                {(branding?.phones?.length > 0 || COMPANY.phones.length > 0) && (
                  <Typography sx={{ fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 0.75, color: '#BAE6FD' }}>
                    <Phone size={14} /> {(branding?.phones?.length > 0 ? branding.phones : COMPANY.phones).join(' · ')}
                  </Typography>
                )}
              </Box>
            )}
          </Box>

          {/* Right Frosted Glass Sign-In Card */}
          <Box
            sx={{
              width: '100%',
              maxWidth: 440,
              mx: 'auto',
              borderRadius: '20px',
              background: 'rgba(255, 255, 255, 0.96)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(186, 230, 253, 0.55)',
              boxShadow: '0 24px 64px rgba(2, 12, 27, 0.48), 0 0 0 1px rgba(255,255,255,0.2) inset',
              overflow: 'hidden',
              animation: 'h2oFadeUp 0.85s ease-out 0.1s both',
            }}
          >
            {/* Aqua Shimmer Top Accent Bar */}
            <Box
              sx={{
                height: 5,
                width: '100%',
                background: 'linear-gradient(90deg, #0284C7 0%, #38BDF8 50%, #0EA5E9 100%)',
              }}
            />

            <Box sx={{ p: { xs: 3, sm: 4 } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
                <Box>
                  <Typography
                    variant="h5"
                    sx={{
                      fontWeight: 800,
                      color: '#0F172A',
                      fontSize: '1.45rem',
                      letterSpacing: '-0.02em',
                      mb: 0.35,
                    }}
                  >
                    Welcome Back
                  </Typography>
                  <Typography sx={{ color: '#64748B', fontSize: '0.84rem' }}>
                    Sign in to access your H2O Enjoy Water workspace
                  </Typography>
                </Box>
                <Box
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: '12px',
                    bgcolor: '#E0F2FE',
                    color: '#0284C7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ShieldCheck size={22} />
                </Box>
              </Box>

              <LoginFormFields
                email={auth.email}
                setEmail={auth.setEmail}
                password={auth.password}
                setPassword={auth.setPassword}
                showPassword={auth.showPassword}
                setShowPassword={auth.setShowPassword}
                error={auth.error}
                loading={auth.loading}
                submitLabel="Sign In to Portal"
                accent="#0284C7"
                accentDark="#0369A1"
                onSubmit={auth.handleSubmit}
              />
            </Box>

            <Divider sx={{ borderColor: '#E2E8F0' }} />
            <Box
              component="footer"
              sx={{
                px: { xs: 3, sm: 4 },
                py: 1.75,
                bgcolor: '#F8FAFC',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 500 }}>
                © {new Date().getFullYear()} {branding?.title || COMPANY.name}
              </Typography>
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#0284C7', letterSpacing: '0.04em' }}>
                {POWERED_BY.label} {POWERED_BY.name}
              </Typography>
            </Box>
          </Box>
        </Box>
      </Box>
    </>
  );
}
