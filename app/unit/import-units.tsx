import { useAuth } from "@/contexts/auth-context";
import { supabase } from "@/lib/supabase-client";
import {
  extractUnitsFromTimetable,
  ExtractedUnit,
} from "@/lib/timetable-ai-service";
import { storage } from "@/lib/storage";
import * as DocumentPicker from "expo-document-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Alert } from '@/lib/alert';
import { SafeAreaView } from "react-native-safe-area-context";

type Step = "capture" | "review" | "done";

export default function ImportUnitsScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<Step>("capture");
  const [units, setUnits] = useState<ExtractedUnit[]>([]);
  const [processing, setProcessing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pick an image using document picker
  const pickImage = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      await processImage(asset.uri);
    } catch (err: any) {
      console.error("[ImportUnits] Pick error:", err);
      Alert.alert("Error", "Failed to pick image.");
    }
  };

  // Read file as base64 and send to AI
  const processImage = async (uri: string) => {
    setProcessing(true);
    setError(null);

    try {
      // Read file as base64 using fetch (works across all platforms)
      const response = await fetch(uri);
      const blob = await response.blob();

      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          // Remove data:image/...;base64, prefix
          const base64Data = result.split(",")[1] || result;
          resolve(base64Data);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      // Determine mime type from URI
      const ext = uri.split(".").pop()?.toLowerCase() || "jpeg";
      const mimeType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

      const result = await extractUnitsFromTimetable(base64, mimeType);

      if (result.error) {
        setError(result.error);
        return;
      }

      if (result.units.length === 0) {
        setError(
          "No units found in the image. Try a clearer photo of your timetable."
        );
        return;
      }

      setUnits(result.units);
      setStep("review");
    } catch (err: any) {
      setError("I couldn't read the units from that image. Try a clearer, well-lit photo of your timetable.");
    } finally {
      setProcessing(false);
    }
  };

  // Update a unit's code or name
  const updateUnit = (index: number, field: "code" | "name", value: string) => {
    const updated = [...units];
    updated[index] = { ...updated[index], [field]: value };
    setUnits(updated);
  };

  // Remove a unit from the list
  const removeUnit = (index: number) => {
    setUnits(units.filter((_, i) => i !== index));
  };

  // Add a manual unit
  const addManualUnit = () => {
    setUnits([...units, { code: "", name: "", confidence: "high" }]);
  };

  // Batch create all confirmed units
  const createUnits = async () => {
    const validUnits = units.filter((u) => u.code.trim() && u.name.trim());
    if (validUnits.length === 0) {
      Alert.alert("No Units", "Please add at least one unit with a code and name.");
      return;
    }

    if (!user?.id) {
      Alert.alert("Error", "You must be logged in to create units.");
      return;
    }

    setCreating(true);
    try {
      // Get class enrollment
      const { data: enrollmentData, error: enrollmentError } = await supabase
        .from("class_enrollments")
        .select("class_id")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (enrollmentError || !enrollmentData?.class_id) {
        Alert.alert(
          "Not Enrolled",
          "You must be enrolled in a class before creating units. Please join a class first using your class code.",
          [
            { text: "Go Back", onPress: () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/unit-dashboard'); }, style: "cancel" },
            {
              text: "Join Class",
              onPress: () => router.replace("/class-management/role-selection-screen"),
            },
          ]
        );
        return;
      }

      const classId = enrollmentData.class_id;

      // Get course_id from class
      const { data: classData } = await supabase
        .from("classes")
        .select("course_name")
        .eq("id", classId)
        .maybeSingle();

      if (!classData?.course_name) {
        throw new Error("Class is not linked to a course.");
      }

      const { data: courseData } = await supabase
        .from("courses")
        .select("id")
        .eq("name", classData.course_name)
        .maybeSingle();

      const courseId = courseData?.id;

      // Get active period
      const { data: activePeriod } = await supabase
        .from("academic_periods")
        .select("id, name")
        .eq("class_id", classId)
        .eq("is_active", true)
        .eq("is_archived", false)
        .order("sequence", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!activePeriod?.id) {
        throw new Error(
          "No active semester found. Create a semester in Config first."
        );
      }

      // Check if the active period already has units
      const { data: existingUnits } = await supabase
        .from("units")
        .select("code")
        .eq("period_id", activePeriod.id)
        .eq("is_active", true);

      const existingCodes = new Set(
        (existingUnits || []).map((u: any) => u.code.toUpperCase())
      );

      // Check how many of the new units are duplicates
      const newUnits = validUnits.filter(
        (u) => !existingCodes.has(u.code.trim().toUpperCase())
      );
      const duplicateCount = validUnits.length - newUnits.length;

      // If the period already has units and some new ones are duplicates, warn the user
      if (existingCodes.size > 0 && duplicateCount > 0) {
        const shouldContinue = await new Promise<boolean>((resolve) => {
          Alert.alert(
            "Duplicate Units Detected",
            `${duplicateCount} unit(s) already exist in "${activePeriod.name}". Only ${newUnits.length} new unit(s) will be added. Continue?`,
            [
              { text: "Cancel", onPress: () => resolve(false), style: "cancel" },
              { text: "Continue", onPress: () => resolve(true) },
            ]
          );
        });

        if (!shouldContinue) {
          return;
        }
      } else if (existingCodes.size > 0) {
        // Period already has units but none are duplicates — still warn
        const shouldContinue = await new Promise<boolean>((resolve) => {
          Alert.alert(
            "Semester Already Has Units",
            `"${activePeriod.name}" already has ${existingCodes.size} unit(s). You are about to add ${newUnits.length} more. Is this correct?`,
            [
              { text: "Cancel", onPress: () => resolve(false), style: "cancel" },
              { text: "Add Units", onPress: () => resolve(true) },
            ]
          );
        });

        if (!shouldContinue) {
          return;
        }
      }

      const unitsToCreate = newUnits.length > 0 ? newUnits : validUnits;

      // Batch insert units
      let created = 0;
      let skipped = 0;

      for (const unit of unitsToCreate) {
        const { error } = await supabase.from("units").insert({
          name: unit.name.trim(),
          code: unit.code.trim().toUpperCase(),
          class_id: classId,
          course_id: courseId,
          period_id: activePeriod.id,
          created_by: user.id,
        });

        if (error) {
          if (error.code === "23505") {
            // Unique constraint — unit code already exists
            skipped++;
          } else {
            console.error("[ImportUnits] Error creating unit:", error);
          }
        } else {
          created++;
        }
      }

      // Clear cache so dashboard refreshes
      await storage.saveData("USER_UNITS", null);
      await storage.saveData("ACADEMIC_INFO", null);

      setStep("done");

      const parts = [];
      if (created > 0) parts.push(`${created} created`);
      if (skipped > 0) parts.push(`${skipped} skipped (already exist)`);

      Alert.alert("Units Imported", parts.join(", "), [
        {
          text: "Go to Dashboard",
          onPress: () => router.replace("/(tabs)/unit-dashboard"),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Couldn't Save Units", "Something went wrong while creating your units. Check your class and semester setup, then try again.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient
        colors={["#FFFFFF", "#F0FDFA", "#FFFFFF"]}
        style={styles.gradient}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/unit-dashboard'); }}>
            <Text style={styles.backButton}>← BACK</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Import Units</Text>
          <Text style={styles.subtitle}>Add units from a timetable photo</Text>
        </View>

        {step === "capture" && (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, justifyContent: "center", paddingVertical: 20 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {processing ? (
              <View style={styles.processingContainer}>
                <ActivityIndicator color="#0F766E" size="large" />
                <Text style={styles.processingText}>
                  Analyzing your document...
                </Text>
                <Text style={styles.processingSubtext}>
                  Reading the units and codes
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.heroGlyph}>
                  <View style={[styles.glyphRow, styles.glyphRowAccent]} />
                  <View style={styles.glyphRow} />
                  <View style={styles.glyphRow} />
                  <View style={[styles.glyphRow, styles.glyphRowShort]} />
                </View>

                <Text style={styles.captureTitle}>Import units</Text>
                <Text style={styles.captureDesc}>
                  Upload a screenshot or photo of your class timetable. If your
                  timetable is a PDF or Word doc, take a screenshot of it first.
                  The units will be listed for you to confirm before anything is
                  created.
                </Text>

                {error && (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={pickImage}
                >
                  <Text style={styles.primaryButtonText}>
                    PICK TIMETABLE IMAGE
                  </Text>
                </TouchableOpacity>

                <View style={styles.divider}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>OR</Text>
                  <View style={styles.dividerLine} />
                </View>

                <TouchableOpacity
                  style={styles.manualButton}
                  onPress={() => {
                    setUnits([
                      { code: "", name: "", confidence: "high" },
                    ]);
                    setStep("review");
                  }}
                >
                  <Text style={styles.manualButtonText}>
                    ADD UNITS MANUALLY
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        )}

        {step === "review" && (
          <ScrollView
            style={styles.reviewContainer}
            contentContainerStyle={styles.reviewContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.reviewHeader}>
              <Text style={styles.reviewTitle}>
                Review Extracted Units
              </Text>
              <Text style={styles.reviewSubtitle}>
                {units.length} unit{units.length !== 1 ? "s" : ""} found —
                edit or remove as needed
              </Text>
            </View>

            {units.map((unit, index) => (
              <View key={index} style={styles.unitCard}>
                <View style={styles.unitHeader}>
                  <View
                    style={[
                      styles.confidenceBadge,
                      unit.confidence === "high"
                        ? styles.confidenceHigh
                        : unit.confidence === "medium"
                        ? styles.confidenceMedium
                        : styles.confidenceLow,
                    ]}
                  >
                    <Text style={styles.confidenceText}>
                      {unit.confidence.toUpperCase()}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => removeUnit(index)}>
                    <Text style={styles.removeButton}>✕</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.inputLabel}>UNIT CODE</Text>
                <TextInput
                  style={styles.input}
                  value={unit.code}
                  onChangeText={(v) => updateUnit(index, "code", v)}
                  placeholder="e.g., MTH 301"
                  placeholderTextColor="#4B5563"
                  autoCapitalize="characters"
                />

                <Text style={styles.inputLabel}>UNIT NAME</Text>
                <TextInput
                  style={styles.input}
                  value={unit.name}
                  onChangeText={(v) => updateUnit(index, "name", v)}
                  placeholder="e.g., Abstract Algebra"
                  placeholderTextColor="#4B5563"
                />
              </View>
            ))}

            <TouchableOpacity
              style={styles.addButton}
              onPress={addManualUnit}
            >
              <Text style={styles.addButtonText}>+ ADD ANOTHER UNIT</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.primaryButton,
                creating && styles.buttonDisabled,
              ]}
              onPress={createUnits}
              disabled={creating}
            >
              {creating ? (
                <ActivityIndicator color="#0F766E" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {`CREATE ${units.filter((u) => u.code && u.name).length} UNIT${
                    units.filter((u) => u.code && u.name).length === 1 ? "" : "S"
                  }`}
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => {
                setStep("capture");
                setUnits([]);
                setError(null);
              }}
            >
              <Text style={styles.retryButtonText}>Try a different document</Text>
            </TouchableOpacity>
          </ScrollView>
        )}

        {step === "done" && (
          <View style={styles.doneContainer}>
            <View style={styles.successRing}>
              <Text style={styles.successCheck}>✓</Text>
            </View>
            <Text style={styles.doneTitle}>Units created</Text>
            <Text style={styles.doneSubtitle}>
              Your new units are ready. Head to the dashboard to start adding
              content.
            </Text>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => router.replace("/(tabs)/unit-dashboard")}
            >
              <Text style={styles.primaryButtonText}>
                Go to Dashboard
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  gradient: { flex: 1 },
  header: { paddingHorizontal: 24, paddingTop: 20, marginBottom: 8 },
  backButton: { color: "#0F766E", fontWeight: "700", fontSize: 14, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: "900", color: "#11181C", marginBottom: 4 },
  subtitle: { fontSize: 14, color: "#4B5563", fontWeight: "500" },

  // Capture step
  captureContainer: { flex: 1, paddingHorizontal: 24, justifyContent: "center" },
  heroGlyph: {
    width: 84, height: 84, borderRadius: 22,
    borderWidth: 1, borderColor: "#99F6E4",
    backgroundColor: "rgba(20,184,166,0.06)",
    justifyContent: "center", gap: 8, paddingHorizontal: 22,
    alignSelf: "center", marginBottom: 28,
  },
  glyphRow: { height: 6, borderRadius: 3, backgroundColor: "#F9FAFB" },
  glyphRowAccent: { backgroundColor: "#14B8A6", width: "55%" },
  glyphRowShort: { width: "40%" },
  captureTitle: { fontSize: 22, fontWeight: "800", color: "#11181C", textAlign: "center", marginBottom: 8 },
  captureDesc: { fontSize: 14, color: "#4B5563", textAlign: "center", lineHeight: 22, marginBottom: 32 },

  processingContainer: { alignItems: "center", paddingVertical: 40 },
  processingText: { fontSize: 18, fontWeight: "700", color: "#11181C", marginTop: 20 },
  processingSubtext: { fontSize: 13, color: "#4B5563", marginTop: 8 },

  errorBox: {
    backgroundColor: "rgba(239,68,68,0.1)", borderWidth: 1, borderColor: "rgba(239,68,68,0.3)",
    borderRadius: 8, padding: 12, marginBottom: 20,
  },
  errorText: { color: "#ef4444", fontSize: 13, textAlign: "center" },

  primaryButton: {
    backgroundColor: "#14B8A6", borderRadius: 12, paddingVertical: 16,
    alignItems: "center", marginBottom: 12,
  },
  primaryButtonText: { fontSize: 16, fontWeight: "800", color: "#FFFFFF", letterSpacing: 0.5 },

  divider: { flexDirection: "row", alignItems: "center", marginVertical: 16 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#FFFFFF" },
  dividerText: { color: "#4B5563", fontSize: 12, fontWeight: "600", marginHorizontal: 12 },

  manualButton: {
    backgroundColor: "transparent", borderWidth: 1, borderColor: "#E5E7EB",
    borderRadius: 12, paddingVertical: 14, alignItems: "center",
  },
  manualButtonText: { fontSize: 14, fontWeight: "600", color: "#4B5563" },

  // Review step
  reviewContainer: { flex: 1 },
  reviewContent: { paddingHorizontal: 24, paddingBottom: 40 },
  reviewHeader: { marginBottom: 16 },
  reviewTitle: { fontSize: 20, fontWeight: "800", color: "#11181C", marginBottom: 4 },
  reviewSubtitle: { fontSize: 13, color: "#4B5563" },

  unitCard: {
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB",
    borderRadius: 12, padding: 16, marginBottom: 12,
  },
  unitHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  confidenceBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  confidenceHigh: { backgroundColor: "rgba(20,184,166,0.2)" },
  confidenceMedium: { backgroundColor: "rgba(245,158,11,0.2)" },
  confidenceLow: { backgroundColor: "rgba(239,68,68,0.2)" },
  confidenceText: { fontSize: 9, fontWeight: "800", color: "#11181C", letterSpacing: 1 },
  removeButton: { color: "#ef4444", fontSize: 18, fontWeight: "700" },

  inputLabel: { fontSize: 10, color: "#4B5563", fontWeight: "700", letterSpacing: 1, marginBottom: 6 },
  input: {
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB",
    borderRadius: 8, padding: 12, fontSize: 15, color: "#11181C", marginBottom: 8,
  },

  addButton: {
    borderWidth: 1, borderColor: "#E5E7EB", borderStyle: "dashed",
    borderRadius: 12, paddingVertical: 14, alignItems: "center", marginBottom: 20,
  },
  addButtonText: { fontSize: 14, fontWeight: "600", color: "#0F766E" },

  retryButton: { alignItems: "center", paddingVertical: 12, marginBottom: 20 },
  retryButtonText: { fontSize: 14, fontWeight: "600", color: "#4B5563" },

  buttonDisabled: { opacity: 0.5 },

  // Done step
  doneContainer: { flex: 1, paddingHorizontal: 24, justifyContent: "center", alignItems: "center" },
  successRing: {
    width: 76, height: 76, borderRadius: 38,
    borderWidth: 2, borderColor: "#14B8A6",
    backgroundColor: "rgba(20,184,166,0.08)",
    alignItems: "center", justifyContent: "center", marginBottom: 24,
  },
  successCheck: { color: "#0F766E", fontSize: 36, fontWeight: "700", lineHeight: 42 },
  doneTitle: { fontSize: 24, fontWeight: "900", color: "#11181C", marginBottom: 8 },
  doneSubtitle: { fontSize: 14, color: "#4B5563", textAlign: "center", lineHeight: 22, marginBottom: 32 },
});
