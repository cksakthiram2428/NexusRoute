/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Header, ActiveTab } from './components/Header';
import { LandingPage } from './components/LandingPage';
import { Preloader } from './components/Preloader';
import { LiveConsole } from './components/LiveConsole';
import { MultiPartDecomposer } from './components/MultiPartDecomposer';
import { BenchmarkVisualizer } from './components/BenchmarkVisualizer';
import { PolicyConfig } from './components/PolicyConfig';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { DocumentAgentStudio } from './components/DocumentAgentStudio';
import { ChatCopilot } from './components/ChatCopilot';
import { LoginPage, UserSession } from './components/LoginPage';
import { FeaturesCenter } from './components/FeaturesCenter';
import { Custom404 } from './components/Custom404';
import { LegalModals } from './components/LegalModals';
import { TraceInspectorModal } from './components/TraceInspectorModal';
import {
  ExecutionTrace,
  ModelSpec,
  RoutingPolicyConfig,
  SystemMetrics,
} from './types/router';
import { DEFAULT_ROUTING_POLICY } from './lib/classifier';
import { SUPPORTED_MODELS } from './lib/pricing';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('landing');
  const [models, setModels] = useState<ModelSpec[]>(SUPPORTED_MODELS);
  const [policy, setPolicy] = useState<RoutingPolicyConfig>(DEFAULT_ROUTING_POLICY);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [selectedTrace, setSelectedTrace] = useState<ExecutionTrace | null>(null);
  const [focusOverrideModal, setFocusOverrideModal] = useState<boolean>(false);

  // Real Firebase Auth session state
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [authInitialized, setAuthInitialized] = useState<boolean>(false);

  // Legal modals
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);

  // Fetch public catalog models + authenticated user workspace data
  const fetchSystemData = useCallback(async (isAuthenticated: boolean) => {
    try {
      const modelsRes = await fetch('/api/models');
      if (modelsRes.ok) {
        const data = await modelsRes.json();
        if (data.models) setModels(data.models);
      }

      if (!isAuthenticated) {
        setPolicy(DEFAULT_ROUTING_POLICY);
        setMetrics(null);
        return;
      }

      const [policyRes, metricsRes] = await Promise.all([
        authFetch('/api/config/routing-policy'),
        authFetch('/api/stats/summary'),
      ]);

      if (policyRes.ok) {
        const pData = await policyRes.json();
        setPolicy(pData);
      }
      if (metricsRes.ok) {
        const mData = await metricsRes.json();
        setMetrics(mData);
      }
    } catch (err) {
      console.error('System data sync error:', err);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setAuthInitialized(true);
        await fetchSystemData(false);
        return;
      }

      try {
        const meRes = await authFetch('/api/auth/me');
        if (meRes.ok) {
          const data = await meRes.json();
          if (data.user) {
            setCurrentUser(data.user);
          }
        } else {
          setCurrentUser({
            email: fbUser.email || '',
            name: fbUser.displayName || 'Workspace Architect',
            organization: 'NexusRoute Enterprise',
            role: 'AI Systems Architect',
            apiKey: 'nx_live_session',
            tier: 'Enterprise Scale',
            monthlyBudgetUsd: 25000,
            avatarUrl: fbUser.photoURL || undefined,
          });
        }
        await fetchSystemData(true);
      } catch (err) {
        console.error('Auth hydration failed:', err);
      } finally {
        setAuthInitialized(true);
      }
    });

    return () => unsubscribe();
  }, [fetchSystemData]);

  const handleGoogleSignIn = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const handleLogout = useCallback(async () => {
    await logOut();
    setCurrentUser(null);
    setMetrics(null);
    setPolicy(DEFAULT_ROUTING_POLICY);
    setSelectedTrace(null);
  }, []);

  const handleExecutionComplete = (_trace: ExecutionTrace) => {
    fetchSystemData(Boolean(currentUser));
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden surface-paper text-[#121417] dark:text-[#F3EFEA] flex flex-col selection:bg-[#E84D1C] selection:text-white font-sans antialiased transition-colors duration-200">
      <Preloader />

      {/* Top Bar Navigation */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        policy={policy}
        totalSavedUsd={metrics?.totalCostSavedUsd || 0}
        currentUser={currentUser}
      />

      {/* Main Content Viewport */}
      <main
        className={`flex-1 w-full overflow-x-hidden ${
          activeTab === 'landing'
            ? 'pt-0 pb-0'
            : 'px-4 sm:px-6 lg:px-8 pt-24 pb-12 max-w-[1440px] mx-auto'
        }`}
      >
        {activeTab === 'landing' && (
          <LandingPage
            onNavigate={(tab) => setActiveTab(tab)}
            onOpenPrivacy={() => setIsPrivacyOpen(true)}
            onOpenTerms={() => setIsTermsOpen(true)}
          />
        )}

        {activeTab !== 'landing' && (
          <div className="space-y-8">
            {activeTab === 'console' && (
              <LiveConsole
                models={models}
                policy={policy}
                currentUser={currentUser}
                onSignIn={handleGoogleSignIn}
                onExecutionComplete={handleExecutionComplete}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'decomposer' && (
              <MultiPartDecomposer
                models={models}
                policy={policy}
                currentUser={currentUser}
                onSignIn={handleGoogleSignIn}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'benchmarks' && (
              <BenchmarkVisualizer onNavigate={(t) => setActiveTab(t)} />
            )}

            {activeTab === 'policy' && (
              <PolicyConfig
                policy={policy}
                models={models}
                currentUser={currentUser}
                onSignIn={handleGoogleSignIn}
                onUpdatePolicy={(newPolicy) => setPolicy(newPolicy)}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsDashboard
                metrics={metrics}
                models={models}
                policy={policy}
                currentUser={currentUser}
                authInitialized={authInitialized}
                onSignIn={handleGoogleSignIn}
                onUpdatePolicy={(newPolicy) => setPolicy(newPolicy)}
                onSelectTrace={(t, focusOverride) => {
                  setSelectedTrace(t);
                  setFocusOverrideModal(Boolean(focusOverride));
                }}
                onRefresh={() => fetchSystemData(Boolean(currentUser))}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'studio' && (
              <DocumentAgentStudio
                models={models}
                currentUser={currentUser}
                authInitialized={authInitialized}
                onSignIn={handleGoogleSignIn}
                onInspectTrace={(t) => {
                  setSelectedTrace(t);
                  setFocusOverrideModal(true);
                }}
                onSystemRefresh={() => fetchSystemData(Boolean(currentUser))}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'chat' && (
              <ChatCopilot
                currentUser={currentUser}
                onSignIn={handleGoogleSignIn}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'features' && (
              <FeaturesCenter
                onOpenPrivacy={() => setIsPrivacyOpen(true)}
                onOpenTerms={() => setIsTermsOpen(true)}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'login' && (
              <LoginPage
                currentUser={currentUser}
                onSignIn={handleGoogleSignIn}
                onUpdateUser={(user) => setCurrentUser(user)}
                onLogout={handleLogout}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === '404' && <Custom404 onNavigate={(t) => setActiveTab(t)} />}
          </div>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#121417]/10 dark:border-[#F3EFEA]/10 surface-paper py-7 px-5 sm:px-8 lg:px-12 text-xs text-[#585B60] dark:text-[#989690] font-sans flex flex-col sm:flex-row items-center justify-between gap-4 w-full mt-auto transition-colors">
        <div className="flex items-center gap-2.5">
          <svg
            className="w-5 h-5 text-[#121417] dark:text-[#F3EFEA]"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 27L18 7L30 27"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M12 27L18 16L27 27"
              stroke="#E84D1C"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-display font-semibold text-[#121417] dark:text-[#F3EFEA]">
            NexusRoute
          </span>
          <span>·</span>
          <span>Dynamic Multi-Model Router</span>
        </div>

        <div className="flex items-center flex-wrap gap-5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('features')}
            className="tag-transparent text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] cursor-pointer transition-colors"
          >
            20/20 Capabilities
          </button>
          <button
            type="button"
            onClick={() => setIsPrivacyOpen(true)}
            className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
          >
            Privacy & Zero-Egress
          </button>
          <button
            type="button"
            onClick={() => setIsTermsOpen(true)}
            className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('404')}
            className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
          >
            404 View
          </button>
        </div>
      </footer>

      {/* Legal & Cookie Compliance Modals */}
      <LegalModals
        isPrivacyOpen={isPrivacyOpen}
        onClosePrivacy={() => setIsPrivacyOpen(false)}
        isTermsOpen={isTermsOpen}
        onCloseTerms={() => setIsTermsOpen(false)}
      />

      {/* Audit Trace Inspector & Admin Manual Override Modal */}
      <TraceInspectorModal
        trace={selectedTrace}
        models={models}
        initialFocusOverride={focusOverrideModal}
        adminName={currentUser?.name || 'Workspace Admin'}
        onClose={() => {
          setSelectedTrace(null);
          setFocusOverrideModal(false);
        }}
        onOverrideApplied={(updatedTrace, updatedPolicy) => {
          setSelectedTrace(updatedTrace);
          if (updatedPolicy) {
            setPolicy(updatedPolicy);
          }
          fetchSystemData(Boolean(currentUser));
        }}
      />
    </div>
  );
}
