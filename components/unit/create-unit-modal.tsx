import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase-client";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Alert } from '@/lib/alert';

interface AcademicInfo {
  courseId: string;
  courseName: string;
  classId?: string;
  periodId?: string | null;
  periodName?: string | null;
}

interface CreateUnitModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  academicInfo: AcademicInfo;
  user: any;
}

export function CreateUnitModal({
  visible,
  onClose,
  onSuccess,
  academicInfo,
  user,
}: CreateUnitModalProps) {
  const [newUnitName, setNewUnitName] = useState("");
  const [newUnitCode, setNewUnitCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  
  // Period creation states
  const [intakeYear, setIntakeYear] = useState(new Date().getFullYear());
  const [intakeMonth, setIntakeMonth] = useState("September");
  const [currentYear, setCurrentYear] = useState(1);
  const [currentSemester, setCurrentSemester] = useState("1");

  const handleCreateUnit = async () => {
    if (!newUnitName.trim() || !newUnitCode.trim()) {
      Alert.alert("Error", "Please fill in all fields");
      return;
    }

    let periodIdToUse = academicInfo.periodId;
    let periodNameToUse = academicInfo.periodName;

    // Function to lookup active period for course
    const lookupActivePeriodForCourse = async () => {
      console.log("[CreateUnit] Looking up active period for course:", academicInfo.courseId);
      
      const { data: activePeriodData, error: activePeriodError } = await supabase
        .from("academic_periods")
        .select("id, name")
        .eq("course_id", academicInfo.courseId)
        .eq("is_active", true)
        .eq("is_archived", false)
        .order("sequence", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (activePeriodError) {
        console.error("[CreateUnit] Error finding active period:", activePeriodError);
      }

      if (activePeriodData) {
        console.log("[CreateUnit] Found active period:", activePeriodData);
        periodIdToUse = activePeriodData.id;
        periodNameToUse = activePeriodData.name;
      } else {
        console.log("[CreateUnit] No active period found for course");
      }
    };

    if (periodIdToUse) {
      const { data: period, error: periodCheckError } = await supabase
        .from("academic_periods")
        .select("id, name")
        .eq("id", periodIdToUse)
        .eq("is_active", true)
        .eq("is_archived", false)
        .maybeSingle();

      if (periodCheckError) {
        console.error(
          "[CreateUnit] Error checking existing period:",
          periodCheckError,
        );
      }

      if (period) {
        periodIdToUse = period.id;
        periodNameToUse = period.name;
      } else {
        console.warn(
          "[CreateUnit] Current period ID no longer exists, falling back to active period",
          periodIdToUse,
        );
        await lookupActivePeriodForCourse();
      }
    } else {
      console.log(
        "[CreateUnit] academicInfo has no period, checking active period from database",
      );
      await lookupActivePeriodForCourse();
    }

    if (!periodIdToUse) {
      console.log(
        "[CreateUnit] No period found or stale period ID, showing period creation modal",
      );

      setShowPeriodModal(true);
      return; // Don't proceed with unit creation yet
    }

    try {
      setIsSubmitting(true);

      console.log("[CreateUnit] Creating unit with period:", periodIdToUse);

      const { data, error } = await supabase
        .from("units")
        .insert({
          name: newUnitName,
          code: newUnitCode.toUpperCase(),
          class_id: academicInfo.classId || academicInfo.courseId,
          course_id: academicInfo.courseId,
          period_id: periodIdToUse,
          created_by: user?.id,
        })
        .select()
        .single();

      if (error) {
        console.error("[CreateUnit] Unit creation error:", error);

        // Handle specific permission errors
        if (
          error.code === "42501" ||
          error.message.includes("permission denied")
        ) {
          throw new Error(
            "Permission denied. Make sure you are a Class Representative for this course.",
          );
        }

        // Handle foreign key constraint errors
        if (
          error.code === "23503" ||
          error.message.includes("foreign key constraint")
        ) {
          throw new Error(
            "Invalid academic period. Please try again or contact support.",
          );
        }

        // Duplicate in this semester (UNIQUE(code, period_id)): name the
        // owner instead of a raw constraint error, since the same code may
        // legitimately exist in another class/semester.
        if (error.code === "23505") {
          let where = "this semester";
          try {
            const { data: owner } = await supabase
              .from("units")
              .select("classes(name)")
              .eq("code", newUnitCode.toUpperCase())
              .eq("period_id", periodIdToUse)
              .limit(1)
              .maybeSingle();
            const ownerName = (owner as any)?.classes?.name;
            if (ownerName) where = `${ownerName} (${where})`;
          } catch {
            // Owner lookup is best-effort; fall through to the generic message.
          }
          throw new Error(
            `${newUnitCode.toUpperCase()} is already in ${where}. The same code can exist in other classes — it just can't repeat here.`,
          );
        }

        throw error;
      }

      // TODO: Add notification system when available
      console.log("[CreateUnit] Unit created successfully:", data);

      onClose();
      setNewUnitName("");
      setNewUnitCode("");
      onSuccess();
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to create unit.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreatePeriod = async () => {
    try {
      setIsSubmitting(true);

      const semesterNum = parseInt(currentSemester) || 1;
      const periodName = `Year ${currentYear} Semester ${semesterNum}`;

      console.log("[CreateUnit] Creating period:", periodName);

      // Archive any existing active periods for this class/course before creating a new one
      const archiveFilter = academicInfo.classId
        ? supabase.from("academic_periods").update({
            is_active: false,
            is_archived: true,
            end_date: new Date().toISOString().slice(0, 10),
          }).eq("class_id", academicInfo.classId).eq("is_active", true)
        : supabase.from("academic_periods").update({
            is_active: false,
            is_archived: true,
            end_date: new Date().toISOString().slice(0, 10),
          }).eq("course_id", academicInfo.courseId).eq("is_active", true);

      const { error: archiveError } = await archiveFilter;
      if (archiveError) {
        console.warn("[CreateUnit] Failed to archive existing periods:", archiveError.message);
      }

      const { data: newPeriod, error: periodError } = await supabase
        .from("academic_periods")
        .insert({
          name: periodName,
          class_id: academicInfo.classId || null,
          course_id: academicInfo.courseId,
          intake_year: intakeYear,
          intake_month: intakeMonth,
          current_year: currentYear,
          semester: periodName,
          is_active: true,
          is_archived: false,
        })
        .select()
        .single();

      if (periodError) {
        console.error("[CreateUnit] Period creation error:", periodError);
        throw periodError;
      }

      console.log("[CreateUnit] Period created successfully:", newPeriod);

      // Update academic info with new period
      const updatedAcademicInfo = {
        ...academicInfo,
        periodId: newPeriod.id,
        periodName: newPeriod.name,
      };

      await storage.saveData("ACADEMIC_INFO", {
        ...updatedAcademicInfo,
        course: { id: updatedAcademicInfo.courseId, name: updatedAcademicInfo.courseName, duration: 4 },
      });

      setShowPeriodModal(false);
      
      // Now proceed with unit creation using the new period
      setNewUnitName(newUnitName);
      setNewUnitCode(newUnitCode);
      
      // Call handleCreateUnit again with the new period
      setTimeout(() => handleCreateUnit(), 100);
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to create academic period.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        visible={visible}
        animationType="slide"
        transparent={true}
        onRequestClose={onClose}
      >
        <KeyboardAvoidingView behavior="padding" style={styles.modalOverlay}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <View style={styles.modalContent}>
              <LinearGradient
                colors={['rgba(20,184,166,0.1)', 'rgba(20,184,166,0.02)']}
                style={styles.modalHeader}
              >
                <View style={styles.modalIconContainer}>
                  <Text style={styles.modalIcon}>+</Text>
                </View>
                <Text style={styles.modalTitle}>Create New Unit</Text>
                <Text style={styles.modalSubtitle}>
                  Add a new subject or module to your course
                </Text>
              </LinearGradient>

              <View style={styles.modalBody}>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>UNIT CODE</Text>
                  <View style={styles.inputContainer}>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g., CSC 111"
                      placeholderTextColor="#4B5563"
                      value={newUnitCode}
                      onChangeText={setNewUnitCode}
                      autoCapitalize="characters"
                    />
                    <View style={styles.inputIcon}>
                      <Text style={styles.inputIconText}>#</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>UNIT NAME</Text>
                  <View style={styles.inputContainer}>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g., Introduction to Programming"
                      placeholderTextColor="#4B5563"
                      value={newUnitName}
                      onChangeText={setNewUnitName}
                    />
                    <View style={styles.inputIcon}>
                      <Text style={styles.inputIconText}>A</Text>
                    </View>
                  </View>
                </View>
              </View>

              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.modalButton, styles.cancelButton]}
                  onPress={onClose}
                  disabled={isSubmitting}
                >
                  <Text style={styles.cancelButtonText}>CANCEL</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalButton, styles.submitButton]}
                  onPress={handleCreateUnit}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#11181C" />
                  ) : (
                    <Text style={styles.submitButtonText}>CREATE</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Period Creation Modal */}
      <Modal
        visible={showPeriodModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPeriodModal(false)}
      >
        <KeyboardAvoidingView behavior="padding" style={styles.modalOverlay}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Create Academic Period</Text>
              <Text style={styles.modalSubtitle}>
                Set up the academic period for your units
              </Text>

              <Text style={styles.label}>INTAKE YEAR</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., 2023"
                placeholderTextColor="#4B5563"
                value={intakeYear.toString()}
                onChangeText={(text) =>
                  setIntakeYear(parseInt(text) || new Date().getFullYear())
                }
                keyboardType="numeric"
              />

              <Text style={styles.label}>INTAKE MONTH</Text>
              <View style={styles.pickerContainer}>
                {["January", "May", "September"].map((month) => (
                  <TouchableOpacity
                    key={month}
                    style={[
                      styles.pickerOption,
                      intakeMonth === month && styles.pickerOptionSelected,
                    ]}
                    onPress={() => setIntakeMonth(month)}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        intakeMonth === month &&
                          styles.pickerOptionTextSelected,
                      ]}
                    >
                      {month}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>CURRENT YEAR</Text>
              <View style={styles.pickerContainer}>
                {[1, 2, 3, 4, 5, 6].map((year) => (
                  <TouchableOpacity
                    key={year}
                    style={[
                      styles.pickerOption,
                      currentYear === year && styles.pickerOptionSelected,
                    ]}
                    onPress={() => setCurrentYear(year)}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        currentYear === year && styles.pickerOptionTextSelected,
                      ]}
                    >
                      Year {year}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>SEMESTER</Text>
              <View style={styles.pickerContainer}>
                {[1, 2, 3].map((sem) => (
                  <TouchableOpacity
                    key={sem}
                    style={[
                      styles.pickerOption,
                      currentSemester === `${sem}` &&
                        styles.pickerOptionSelected,
                    ]}
                    onPress={() => setCurrentSemester(`${sem}`)}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        currentSemester === `${sem}` &&
                          styles.pickerOptionTextSelected,
                      ]}
                    >
                      Semester {sem}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.periodPreview}>
                <Text style={styles.periodPreviewLabel}>
                  Period will be created as:
                </Text>
                <Text style={styles.periodPreviewName}>
                  Year {currentYear} Semester {parseInt(currentSemester) || 1}
                </Text>
              </View>

              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.modalButton, styles.cancelButton]}
                  onPress={() => setShowPeriodModal(false)}
                  disabled={isSubmitting}
                >
                  <Text style={styles.cancelButtonText}>CANCEL</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalButton, styles.submitButton]}
                  onPress={handleCreatePeriod}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#11181C" />
                  ) : (
                    <Text style={styles.submitButtonText}>CREATE PERIOD</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.8)",
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    width: "90%",
    maxWidth: 420,
    overflow: "hidden",
    shadowColor: "#14B8A6",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  modalHeader: {
    padding: 24,
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#99F6E4",
  },
  modalIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(20,184,166,0.2)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  modalIcon: {
    fontSize: 28,
    fontWeight: "700",
    color: "#0F766E",
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#11181C",
    marginBottom: 8,
    textAlign: "center",
  },
  modalSubtitle: {
    fontSize: 14,
    color: "#4B5563",
    textAlign: "center",
    lineHeight: 20,
  },
  modalBody: {
    padding: 24,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputContainer: {
    position: "relative",
  },
  inputIcon: {
    position: "absolute",
    right: 16,
    top: "50%",
    marginTop: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(20,184,166,0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  inputIconText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0F766E",
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: "#11181C",
    borderWidth: 1,
    borderColor: "#99F6E4",
  },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 24,
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
  },
  cancelButton: {
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#4B5563",
    textAlign: "center",
  },
  submitButton: {
    marginLeft: 8,
    backgroundColor: "#14B8A6",
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
  },
  label: {
    color: "#4B5563",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 8,
  },
  pickerContainer: {
    marginBottom: 16,
  },
  pickerOption: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    marginBottom: 8,
  },
  pickerOptionSelected: {
    backgroundColor: "#14B8A6",
  },
  pickerOptionText: {
    color: "#11181C",
    fontSize: 16,
  },
  pickerOptionTextSelected: {
    color: "#11181C",
    fontWeight: "600",
  },
  periodPreview: {
    backgroundColor: "#FFFFFF",
    padding: 12,
    borderRadius: 8,
    marginTop: 16,
  },
  periodPreviewLabel: {
    color: "#4B5563",
    fontSize: 12,
    marginBottom: 4,
  },
  periodPreviewName: {
    color: "#11181C",
    fontSize: 14,
    fontWeight: "600",
  },
});
