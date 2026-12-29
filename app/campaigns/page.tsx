"use client";

/**
 * /campaigns — every campaign you are in, split by your role there. Opening one
 * decides whether you see the DM pages or the player pages. Campaigns you lead can
 * also be renamed, deleted and given a party here.
 */

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Input,
  PageShell,
  Pill,
  SectionTitle,
  Textarea,
} from "../components/ui";
import { useAppStore } from "../lib/store/appStore";
import { isCloudPending } from "../lib/store/cloudSync";
import { useOpenCampaign } from "../lib/store/useOpenCampaign";
import { getPartyPcs, groupCampaigns } from "../lib/engine/campaignSelectors";
import { ParticipantAvatar } from "../components/ParticipantAvatar";
import { Moon, Sunset, Trash2, Users } from "lucide-react";
import { useAccess } from "../lib/auth/AccessProvider";
import { createSupabaseClient } from "../lib/supabase/client";
import { applyLongRest, applyShortRest } from "../lib/engine/pcEngine";

// ---------------------------------------------------------------------------
// Sub-component: party management for a single campaign
// ---------------------------------------------------------------------------
function CampaignPartySection({ campaignId }: { campaignId: string }) {
  const { state, addCampaignMember, removeCampaignMember, updatePc } = useAppStore();

  const memberPcIds = useMemo(
    () =>
      new Set(
        state.campaignMembers
          .filter((m) => m.campaignId === campaignId)
          .map((m) => m.pcId)
      ),
    [state.campaignMembers, campaignId]
  );

  const members = state.pcs.filter((pc) => memberPcIds.has(pc.id));
  // Never a character of yours from a campaign someone else leads.
  const played = new Set(groupCampaigns(state.campaigns).played.map((c) => c.id));
  const playedPcIds = new Set(
    state.campaignMembers.filter((m) => played.has(m.campaignId)).map((m) => m.pcId)
  );
  const nonMembers = state.pcs.filter((pc) => !memberPcIds.has(pc.id) && !playedPcIds.has(pc.id));

  return (
    <div className="mt-4 space-y-3">
      <p className="text-xs uppercase tracking-[0.25em] text-muted">Party</p>

      {members.length === 0 && (
        <p className="text-sm text-muted">No party members yet.</p>
      )}

      <ul className="flex flex-col gap-2">
        {members.map((pc) => (
          <li
            key={pc.id}
            className="flex items-center gap-3 rounded-xl border border-black/10 bg-surface-strong px-3 py-2"
          >
            <ParticipantAvatar name={pc.name} visual={pc.visual} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{pc.name}</p>
              <p className="text-xs text-muted">
                {[pc.race, pc.className, `Lvl ${pc.level}`].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Button
              variant="outline"
              className="px-2 py-1 text-xs"
              onClick={() => removeCampaignMember(campaignId, pc.id)}
              aria-label={`Remove ${pc.name} from party`}
            >
              <Trash2 size={12} />
              <span className="ml-1">Remove</span>
            </Button>
          </li>
        ))}
      </ul>

      {nonMembers.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.25em] text-muted">Add to party</p>
          <div className="flex flex-wrap gap-2">
            {nonMembers.map((pc) => (
              <button
                key={pc.id}
                type="button"
                onClick={() => addCampaignMember(campaignId, pc.id)}
                className="flex items-center gap-1.5 rounded-full border border-black/10 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-accent hover:text-accent"
              >
                <Users size={11} />
                {pc.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {members.length > 0 && (
        <div className="pt-2 border-t border-black/10 flex flex-wrap gap-2">
          <p className="w-full text-xs uppercase tracking-[0.25em] text-muted">Rest party</p>
          <Button
            variant="ghost"
            className="text-xs"
            onClick={() => {
              if (confirm(`Short rest for ${members.map((m) => m.name).join(", ")}?\n\nShort-rest class features will recharge. HP is not changed — apply hit dice healing manually.`)) {
                members.forEach((pc) => updatePc(pc.id, applyShortRest(pc)));
              }
            }}
          >
            <Sunset size={13} />
            <span className="ml-1.5">Short Rest</span>
          </Button>
          <Button
            variant="ghost"
            className="text-xs"
            onClick={() => {
              if (confirm(`Long rest for ${members.map((m) => m.name).join(", ")}?\n\nAll HP restored, all spell slots recovered, all features recharged, death saves cleared.`)) {
                members.forEach((pc) => updatePc(pc.id, applyLongRest(pc)));
              }
            }}
          >
            <Moon size={13} />
            <span className="ml-1.5">Long Rest</span>
          </Button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: for players, in place of the form for a new campaign
// ---------------------------------------------------------------------------
function RequestDmCard() {
  const { access, reload } = useAccess();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const request = async () => {
    setSending(true);
    const { error } = await createSupabaseClient().rpc("request_dm");
    setFailed(Boolean(error));
    if (!error) await reload();
    setSending(false);
  };

  return (
    <Card className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1 basis-60">
        <h3 className="text-lg font-semibold">Lead your own campaign</h3>
        <p role="status" className="mt-0.5 text-sm text-muted">
          {access?.wants_dm
            ? "You have asked for DM access. An admin will answer."
            : "You need DM access to create campaigns. An admin approves it."}
        </p>
        {failed && <p role="alert" className="mt-1 text-sm text-accent">Could not send the request. Try again.</p>}
      </div>
      {!access?.wants_dm && (
        <Button variant="outline" onClick={request} disabled={sending}>
          {sending ? "Asking…" : "Ask for DM access"}
        </Button>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
export default function CampaignsPage() {
  const { state, cloudStatus, addCampaign, updateCampaign, deleteCampaign } = useAppStore();
  const openCampaign = useOpenCampaign();
  const { access, loading: accessLoading } = useAccess();
  // Unknown access (no connection) does not take the form away from a DM.
  const canCreate = access ? access.is_dm : !accessLoading;
  const { led, played } = groupCampaigns(state.campaigns);

  const [form, setForm] = useState({ name: "", description: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: "", description: "" });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleCreate = () => {
    if (!form.name.trim()) return;
    addCampaign(form.name.trim(), form.description.trim() || undefined);
    setForm({ name: "", description: "" });
  };

  const handleStartEdit = (id: string) => {
    const campaign = state.campaigns.find((c) => c.id === id);
    if (!campaign) return;
    setEditingId(id);
    setEditForm({ name: campaign.name, description: campaign.description ?? "" });
  };

  const handleSaveEdit = () => {
    if (!editingId || !editForm.name.trim()) return;
    updateCampaign(editingId, {
      name: editForm.name.trim(),
      description: editForm.description.trim() || undefined,
    });
    setEditingId(null);
  };

  // Encounters scoped per campaign for the encounter count badge
  const encountersByCampaign = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of state.encounters) {
      if (e.campaignId) {
        map[e.campaignId] = (map[e.campaignId] ?? 0) + 1;
      }
    }
    return map;
  }, [state.encounters]);

  return (
    <PageShell>
      <SectionTitle
        title="Campaigns"
        subtitle="Open one to continue. You are the DM in the campaigns you lead and a player in the rest."
      />

      {state.campaigns.length === 0 && (
        <p className="text-sm text-muted">
          {isCloudPending(cloudStatus)
            ? "Loading your campaigns…"
            : canCreate
              ? "No campaigns yet. Create one below, or open the invite link from your DM to join theirs."
              : "No campaigns yet. Open the invite link from your DM to join theirs."}
        </p>
      )}

      {/* --- Campaigns you lead --- */}
      {led.length > 0 && <section className="space-y-4" aria-labelledby="led-heading">
        <h2 id="led-heading" className="text-xl font-semibold text-foreground">Campaigns you lead</h2>
        {led.map((campaign) => {
          const isEditing = editingId === campaign.id;
          const isExpanded = expandedId === campaign.id;
          const encounterCount = encountersByCampaign[campaign.id] ?? 0;

          return (
            <Card
              key={campaign.id}
              className="space-y-2"
            >
              {isEditing ? (
                /* ---- Edit mode ---- */
                <div className="space-y-3">
                  <div className="space-y-1">
                    <p className="text-xs uppercase tracking-[0.25em] text-muted">Name</p>
                    <Input
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && handleSaveEdit()}
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase tracking-[0.25em] text-muted">
                      Description (optional)
                    </p>
                    <Input
                      value={editForm.description}
                      onChange={(e) =>
                        setEditForm({ ...editForm, description: e.target.value })
                      }
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={handleSaveEdit}>Save</Button>
                    <Button variant="ghost" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                /* ---- View mode ---- */
                <>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold text-foreground">
                          {campaign.name}
                        </h3>
                        <Pill label="DM" tone="accent" />
                        {encounterCount > 0 && (
                          <Pill label={`${encounterCount} encounter${encounterCount !== 1 ? "s" : ""}`} />
                        )}
                      </div>
                      {campaign.description && (
                        <p className="mt-0.5 text-sm text-muted">{campaign.description}</p>
                      )}
                      <p className="text-xs text-muted">
                        Created {new Date(campaign.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button onClick={() => openCampaign(campaign)} aria-label={`Open ${campaign.name}`}>
                        Open
                      </Button>
                      <Button variant="ghost" onClick={() => handleStartEdit(campaign.id)}>
                        Rename
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : campaign.id)
                        }
                      >
                        <Users size={14} />
                        <span className="ml-1">Party</span>
                      </Button>
                      <Button
                        variant="outline"
                        className="px-2 py-1 text-xs"
                        onClick={() => {
                          if (
                            confirm(
                              `Delete campaign "${campaign.name}"? This will also remove all its encounters, notes, and log entries.`
                            )
                          ) {
                            deleteCampaign(campaign.id);
                          }
                        }}
                        aria-label={`Delete campaign ${campaign.name}`}
                      >
                        <Trash2 size={12} />
                        <span className="ml-1">Delete</span>
                      </Button>
                    </div>
                  </div>

                  {isExpanded && <CampaignPartySection campaignId={campaign.id} />}
                </>
              )}
            </Card>
          );
        })}
      </section>}

      {/* --- Campaigns you play in --- */}
      {played.length > 0 && <section className="space-y-4" aria-labelledby="played-heading">
        <h2 id="played-heading" className="text-xl font-semibold text-foreground">Campaigns you play in</h2>
        {played.map((campaign) => {
          const characters = getPartyPcs(state, campaign.id);
          return (
            <Card key={campaign.id} className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1 basis-60">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold text-foreground">{campaign.name}</h3>
                  <Pill label="Player" />
                </div>
                {campaign.description && (
                  <p className="mt-0.5 text-sm text-muted">{campaign.description}</p>
                )}
                <p className="mt-0.5 text-sm text-muted">
                  {characters.length > 0
                    ? `You play ${characters.map((pc) => pc.name).join(", ")}`
                    : "You have no character here yet"}
                </p>
              </div>
              <Button onClick={() => openCampaign(campaign)} aria-label={`Open ${campaign.name}`}>
                Open
              </Button>
            </Card>
          );
        })}
      </section>}

      {/* --- Create form --- */}
      {canCreate && (
        <Card className="space-y-4">
          <h3 className="text-lg font-semibold">New campaign</h3>
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-[0.25em] text-muted">Name</p>
            <Input
              placeholder="The Ruins of Deepstone"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-[0.25em] text-muted">
              Description (optional)
            </p>
            <Textarea
              rows={2}
              placeholder="A short-form dungeon crawl…"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end">
            <Button onClick={handleCreate}>Create campaign</Button>
          </div>
        </Card>
      )}
      {access && !access.is_dm && <RequestDmCard />}
    </PageShell>
  );
}
