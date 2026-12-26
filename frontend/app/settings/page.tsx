"use client";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth";
import axios from "axios";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export default function SettingsPage() {
  const { getToken, userId, isLoaded, isSignedIn } = useAuth();
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const fetchSettings = async () => {
      if (!isLoaded) return;
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const token = await getToken();
        const res = await axios.get(`http://127.0.0.1:3000/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setSettings(res.data);
        setLoadError(null);
      } catch (err: any) {
        console.error(err);
        const message = err.response?.data?.message;
        const conflict =
          err.response?.status === 409 && typeof message === "string"
            ? message
            : null;
        setLoadError(conflict);
        toast.error(conflict || "Failed to load settings");
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, [getToken, userId, isLoaded]);

  const updateSetting = async (key: string, value: any) => {
    if (!settings) return;
    const oldSettings = { ...settings };
    setSettings({ ...settings, [key]: value });

    try {
      const token = await getToken();
      await axios.patch(
        `http://127.0.0.1:3000/users/me`,
        { [key]: value },
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      toast.success("Settings saved");
    } catch (err) {
      console.error(err);
      toast.error("Failed to save settings");
      setSettings(oldSettings);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex justify-center items-center bg-background">
        <Loader2 className="w-10 h-10 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-background flex flex-col items-center justify-center gap-4 px-4">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Sign in to manage preferences
        </h1>
        <p className="text-sm text-muted-foreground text-center max-w-sm">
          Account settings are available after you join with a .edu email.
        </p>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-background flex flex-col items-center justify-center gap-4 px-4">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Failed to load settings
        </h1>
        <p className="text-sm text-muted-foreground text-center max-w-sm">
          {loadError || "Your preferences could not be loaded. Refresh the page to try again."}
        </p>
      </div>
    );
  }

  const alertRows = [
    {
      key: "notifyMessages",
      label: "Direct Messages from Buyers/Sellers",
    },
    { key: "notifyComments", label: "Questions on your items" },
    { key: "notifyWishlists", label: "When someone wishlists your items" },
    { key: "notifyMeetups", label: "Meetup & Reservation Updates" },
    {
      key: "notifyReminders",
      label: "Nudges about pending offers, pickups & ratings",
    },
  ] as const;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-background pt-10 px-4 pb-20 md:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">
            Account Preferences
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your Orbit notifications, safety tools, and campus settings.
          </p>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-10"
        >
          <section className="grid gap-6 border-t border-border pt-8 md:grid-cols-[200px_1fr]">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Campus Alerts & Notifications
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Control how you stay updated on your marketplace activity and
                campus meetups.
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-sm font-medium text-foreground">
                    Orbit Digest & Updates
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Receive important alerts straight to your university inbox.
                  </p>
                </div>
                <Checkbox
                  checked={settings.emailNotifications}
                  onCheckedChange={(checked) =>
                    updateSetting("emailNotifications", checked)
                  }
                  className="mt-0.5 h-5 w-5 rounded-[4px]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h3 className="text-sm font-medium text-foreground mb-2">
                    Email frequency
                  </h3>
                  <Select
                    value={settings.emailFrequency}
                    onValueChange={(val) =>
                      updateSetting("emailFrequency", val)
                    }
                  >
                    <SelectTrigger className="w-full bg-card border-border">
                      <SelectValue placeholder="Select frequency" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="never">Never</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <h3 className="text-sm font-medium text-foreground mb-2">
                    Digest time (local)
                  </h3>
                  <Select
                    value={settings.digestTime}
                    onValueChange={(val) => updateSetting("digestTime", val)}
                  >
                    <SelectTrigger className="w-full bg-card border-border">
                      <SelectValue placeholder="Select time" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="04:00">04:00</SelectItem>
                      <SelectItem value="08:00">08:00</SelectItem>
                      <SelectItem value="12:00">12:00</SelectItem>
                      <SelectItem value="18:00">18:00</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-medium text-foreground mb-3">
                  Email me about
                </h3>
                <div className="divide-y divide-border border-y border-border">
                  {alertRows.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center justify-between gap-4 py-3"
                    >
                      <span className="text-sm text-foreground">{row.label}</span>
                      <Checkbox
                        checked={settings[row.key]}
                        onCheckedChange={(checked) =>
                          updateSetting(row.key, checked)
                        }
                        className="h-5 w-5 rounded-[4px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="grid gap-6 border-t border-border pt-8 md:grid-cols-[200px_1fr]">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Safety & Community Preferences
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Customize your Orbit browsing experience to keep campus trading
                safe.
              </p>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium text-foreground">
                  Campus Content Filter
                </h3>
                <p className="text-sm text-muted-foreground">
                  Automatically hide explicit language and inappropriate content
                  from your feed and messages.
                </p>
              </div>
              <Checkbox
                checked={settings.profanityFilter}
                onCheckedChange={(checked) =>
                  updateSetting("profanityFilter", checked)
                }
                className="mt-0.5 h-5 w-5 rounded-[4px]"
              />
            </div>
          </section>
        </motion.div>
      </div>
    </div>
  );
}
