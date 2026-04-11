import { UnitBulletinTab } from "@/components/tabs/unit-bulletin-tab";
import { VaultTab } from "@/components/tabs/vault-tab";
import { useAuth } from "@/contexts/auth-context";
import { PushNotificationService } from "@/lib/push-notification-service";
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase-client";
import { createMaterialTopTabNavigator } from "@react-navigation/material-top-tabs";
import { LinearGradient } from "expo-linear-gradient";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const { width } = Dimensions.get("window");
const Tab = createMaterialTopTabNavigator();

type Unit = {
  id: string;
  name: string;
  code: string;
};

type AcademicInfo = {
  courseId: string;
  courseName: string;
  currentYear: number;
  joiningYear: number;
  periodId: string | null;
  periodName: string | null;
};

// ─── Role check hook ──────────────────────────────────────────────────────────

/**
 * Checks directly from the DB whether the current user is a class rep.
 *
 * Strategy:
 *   Step 1 — query users.role on mount (only needs user.id, runs immediately).
 *             If role === 'class_rep' we're done — no need for courseId.
 *   Step 2 — if Step 1 didn't confirm rep, and courseId becomes available,
 *             check enrollments.role as a course-scoped fallback.
 *
 * Keeping the two checks in separate effects prevents courseId changes from
 * re-running (and briefly resetting) the users-table check that already passed.
 */
function useIsClassRep(courseId: string | null | undefined) {
  const { user } = useAuth();
  const [isClassRep, setIsClassRep] = useState(false);

  // Step 1: check users table — runs once when user.id is available
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;

    supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("[useIsClassRep] users table check failed:", error);
          return;
        }
        console.log("[useIsClassRep] users.role from DB:", data?.role);
        if (data?.role === "class_rep") setIsClassRep(true);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]); // ← only user.id, never re-runs due to courseId changes

  // Step 2: enrollments fallback — only runs if Step 1 didn't already set true
  useEffect(() => {
    if (!user?.id || !courseId || isClassRep) return;
    let cancelled = false;

    supabase
      .from("enrollments")
      .select("role")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("[useIsClassRep] enrollments check failed:", error);
          return;
        }
        console.log("[useIsClassRep] enrollments.role from DB:", data?.role);
        if (data?.role === "class_rep") setIsClassRep(true);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, courseId, isClassRep]);

  return { isClassRep };
}

// ─── Data hook ────────────────────────────────────────────────────────────────

function useUserUnits() {
  const { user } = useAuth();
  const [viewingPeriodId, setViewingPeriodId] = useState<string | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [academicInfo, setAcademicInfo] = useState<AcademicInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;

    // Initial load from cache to show data immediately
    const loadFromCache = async () => {
      try {
        const [cachedUnits, cachedInfo] = await Promise.all([
          storage.getData<Unit[]>("USER_UNITS"),
          storage.getData<AcademicInfo>("ACADEMIC_INFO"),
        ]);

        if (cachedUnits) setUnits(cachedUnits);
        if (cachedInfo) setAcademicInfo(cachedInfo);

        // If we have cached units, we can set loading to false early
        if (cachedUnits && cachedUnits.length > 0) {
          setLoading(false);
        }
      } catch (e) {
        console.warn("Error loading from cache:", e);
      }
    };

    loadFromCache().then(() => {
      loadData(user.id, viewingPeriodId);
    });
  }, [user, viewingPeriodId]);

  const loadData = async (userId: string, targetPeriodId: string | null) => {
    // Keep ref for timeout so we can clear it in both places
    let timeout: ReturnType<typeof setTimeout> | null = null;

    try {
      // Only show full loading if we don't have units yet
      if (units.length === 0) {
        setLoading(true);
      }
      setError(null);

      timeout = setTimeout(() => {
        console.warn("[UnitDashboard] Load timeout - forcing complete");
        setLoading(false);
      }, 8000);

      const { data: info, error: infoError } = await supabase
        .from("student_academic_info")
        .select(
          `
          course_id, 
          current_year, 
          joining_year, 
          current_period_id,
          course_name,
          course_code
        `,
        )
        .eq("user_id", userId)
        .maybeSingle();

      if (timeout) clearTimeout(timeout);

      if (infoError) throw infoError;
      if (!info) {
        setError("No academic info found. Please complete onboarding.");
        setLoading(false);
        return;
      }

      const courseName =
        (info as any).course_name || "My Course";

      let periodId: string | null = info.current_period_id ?? null;
      let periodName: string | null = null;

      const resolveActivePeriod = async () => {
        const { data: activePeriod, error: activePeriodError } = await supabase
          .from("class_periods")
          .select("id, name")
          .eq("class_id", info.course_id)
          .eq("year", info.joining_year)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();

        if (activePeriodError) {
          console.error(
            "[UnitDashboard] Error resolving active period:",
            activePeriodError,
          );
          return null;
        }

        if (activePeriod) {
          periodId = activePeriod.id;
          periodName = activePeriod.name;
          return activePeriod;
        }

        return null;
      };

      if (periodId) {
        const { data: period } = await supabase
          .from("academic_periods")
          .select("id, name")
          .eq("id", periodId)
          .maybeSingle();

        if (period) {
          periodName = period.name;
        } else {
          console.warn(
            "[UnitDashboard] student_academic_info.current_period_id is stale; falling back to active period",
            periodId,
          );
          await resolveActivePeriod();
        }
      } else {
        await resolveActivePeriod();
      }

      const activePeriodId = targetPeriodId || periodId;

      let activePeriodName = periodName;
      if (targetPeriodId && targetPeriodId !== periodId) {
        const { data: p } = await supabase
          .from("academic_periods")
          .select("name")
          .eq("id", targetPeriodId)
          .maybeSingle();
        activePeriodName = p?.name || "Archive";
      }

      const newInfo: AcademicInfo = {
        courseId: info.course_id,
        courseName,
        currentYear: info.current_year,
        joiningYear: info.joining_year,
        periodId: activePeriodId,
        periodName: activePeriodName,
      };
      setAcademicInfo(newInfo);

      let fetchedUnits: Unit[] = [];
      if (!activePeriodId) {
        const { data: allUnits, error: unitErr } = await supabase
          .from("units")
          .select("id, name, code")
          .eq("course_id", info.course_id)
          .order("code");

        if (unitErr) throw unitErr;
        fetchedUnits = allUnits ?? [];
      } else {
        const { data: periodUnits, error: unitErr } = await supabase
          .from("units")
          .select("id, name, code")
          .eq("course_id", info.course_id)
          .eq("period_id", activePeriodId)
          .order("code");

        if (unitErr) throw unitErr;
        fetchedUnits = periodUnits ?? [];
      }

      setUnits(fetchedUnits);

      await storage.saveData("USER_UNITS", fetchedUnits);
      await storage.saveData("ACADEMIC_INFO", {
        ...info,
        course: { id: info.course_id, name: courseName, duration: 4 },
      });
    } catch (err: any) {
      console.error("Error loading unit dashboard:", err);
      setError("Failed to load units. Please try again.");

      const cachedUnits = await storage.getData<Unit[]>("USER_UNITS");
      if (cachedUnits) {
        setUnits(cachedUnits);
        setError(null);
      }
    } finally {
      if (timeout) clearTimeout(timeout);
      setLoading(false);
    }
  };

  const refresh = () => {
    if (user) loadData(user.id, viewingPeriodId);
  };

  return { units, academicInfo, loading, error, refresh };
}

// ─── Animation helper ─────────────────────────────────────────────────────────

function FadeIn({
  delay = 0,
  children,
  style,
}: {
  delay?: number;
  children: React.ReactNode;
  style?: any;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const tx = useRef(new Animated.Value(10)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 500,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(tx, {
        toValue: 0,
        duration: 500,
        delay,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);
  return (
    <Animated.View
      style={[style, { opacity, transform: [{ translateY: tx }] }]}
    >
      {children}
    </Animated.View>
  );
}

// ─── Unit list screen ─────────────────────────────────────────────────────────

function CurrentUnitsView({
  onSelectUnit,
}: {
  onSelectUnit: (unit: Unit) => void;
}) {
  const router = useRouter();
  const { user, role, isEnrolled, loading: authLoading } = useAuth();
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const [viewingPeriodId, setViewingPeriodId] = useState<string | null>(null);
  const { units, academicInfo, loading, error, refresh } = useUserUnits();

  // Enrollment check
  useEffect(() => {
    if (!authLoading && user && !isEnrolled && role !== 'admin') {
      router.replace('/auth');
    }
  }, [authLoading, user, isEnrolled, role]);

  // Role checked directly from DB
  const { isClassRep } = useIsClassRep(academicInfo?.courseId);

  // Redirect class reps without academic info to create course
  useEffect(() => {
    if (!loading && !academicInfo && isClassRep && user) {
      console.log('Class rep without academic info - should redirect to create course');
      // For now, show an alert. In a real app, you'd use router navigation
      Alert.alert(
        'Course Required',
        'As a Class Representative, you need to create a course first. Please complete the onboarding process.',
        [
          {
            text: 'Go to Onboarding',
            onPress: () => {
              // TODO: Implement proper navigation to onboarding
              console.log('Navigate to onboarding');
            }
          }
        ]
      );
    }
  }, [loading, academicInfo, isClassRep, user]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newUnitName, setNewUnitName] = useState("");
  const [newUnitCode, setNewUnitCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Period creation modal state
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [intakeYear, setIntakeYear] = useState(new Date().getFullYear());
  const [intakeMonth, setIntakeMonth] = useState("January");
  const [currentYear, setCurrentYear] = useState(1);
  const [currentSemester, setCurrentSemester] = useState("First Semester");

  const periodLabel = academicInfo?.periodName
    ? `${academicInfo.periodName.toUpperCase()} · YEAR ${academicInfo.currentYear}`
    : academicInfo
      ? `YEAR ${academicInfo.currentYear}`
      : "";

  const sendUnitCreationNotification = async (
    unitId: string,
    courseId: string,
    unitName: string,
    creatorName: string,
    periodName: string | null = academicInfo?.periodName,
  ) => {
    try {
      const { data: enrollments, error: enrollmentsError } = await supabase
        .from("enrollments")
        .select("user_id")
        .eq("course_id", courseId);

      if (enrollmentsError) {
        console.error(
          "[UnitDashboard] Error fetching enrollments:",
          enrollmentsError,
        );
        return;
      }

      const allUserIds = enrollments?.map((e) => e.user_id) || [];

      if (allUserIds.length === 0) return;

      const notificationTitle = "🏛️ New Unit Created";
      const notificationBody = `${creatorName} created unit "${unitName}" for ${academicInfo?.courseName || "Course"} ${academicInfo?.currentYear || ""}${periodName ? ` - ${periodName}` : ""}`;

      const { data: usersWithTokens, error: tokenError } = await supabase
        .from("users")
        .select("id, fcm_token")
        .in("id", allUserIds)
        .not("fcm_token", "is", null);

      if (tokenError)
        console.error("[UnitDashboard] Error checking FCM tokens:", tokenError);

      if (usersWithTokens && usersWithTokens.length > 0) {
        try {
          await PushNotificationService.sendToUsers(
            allUserIds,
            notificationTitle,
            notificationBody,
            {
              type: "unit_creation",
              unitId,
              courseId,
              unitName,
              creatorName,
              courseName: academicInfo?.courseName,
              currentYear: academicInfo?.currentYear,
              periodName,
            },
          );
        } catch (pushError) {
          console.error(
            "[UnitDashboard] Error sending push notifications:",
            pushError,
          );
        }
      }

      // Local confirmation notification for the creator
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: "✅ Unit Created",
            body: `"${unitName}" has been created for ${academicInfo?.courseName || "Course"} ${academicInfo?.currentYear || ""}${periodName ? ` - ${periodName}` : ""}`,
            data: {
              type: "unit_complete",
              unitId,
              unitName,
              courseName: academicInfo?.courseName,
              currentYear: academicInfo?.currentYear,
              periodName,
            },
            sound: "default",
          },
          trigger: null,
        });
      } catch (localError) {
        console.error(
          "[UnitDashboard] Error sending local notification:",
          localError,
        );
      }
    } catch (error) {
      console.error(
        "[UnitDashboard] Error sending unit creation notification:",
        error,
      );
    }
  };

  const handleCreatePeriodAndUnit = async () => {
    if (!academicInfo?.courseId) {
      Alert.alert("Error", "Missing academic context (course).");
      return;
    }

    try {
      setIsSubmitting(true);

      // Generate period name and slug using the new structure
      const periodName = `${intakeYear} ${intakeMonth} Intake - ${currentYear}${currentYear === 1 ? "st" : currentYear === 2 ? "nd" : currentYear === 3 ? "rd" : "th"} Year - ${currentSemester}`;
      const periodSlug = `${intakeYear}-${intakeMonth.toLowerCase()}-intake-${currentYear}-year-${currentSemester.toLowerCase().replace(/\s+/g, "-")}`;

      console.log("[UnitDashboard] Creating period:", periodName);

      // Check if period already exists using the new unique constraint
      // Only check the new fields if they're all provided (for new periods)
      const periodQuery = supabase
        .from("academic_periods")
        .select("id, name")
        .eq("course_id", academicInfo.courseId)
        .eq("joining_year", intakeYear);

      // If we have all the new fields, use them for precise matching
      if (intakeMonth && currentYear && currentSemester) {
        periodQuery
          .eq("intake_month", intakeMonth)
          .eq("current_year", currentYear)
          .eq("semester", currentSemester);
      }

      const { data: existingPeriod, error: findError } =
        await periodQuery.maybeSingle();

      if (findError) {
        console.error(
          "[UnitDashboard] Error finding existing period:",
          findError,
        );
        Alert.alert(
          "Error",
          `Failed to check existing period: ${findError.message}`,
        );
        return;
      }

      let periodIdToUse: string;

      if (existingPeriod) {
        console.log(
          "[UnitDashboard] Found existing period:",
          existingPeriod.name,
        );
        periodIdToUse = existingPeriod.id;
      } else {
        // Create new academic period with the new structure
        const { data: newPeriod, error: createPeriodError } = await supabase
          .from("academic_periods")
          .insert({
            name: periodName,
            slug: periodSlug,
            course_id: academicInfo.courseId,
            joining_year: intakeYear,
            intake_month: intakeMonth,
            current_year: currentYear,
            semester: currentSemester,
            is_active: true,
            sequence: currentSemester === "Second Semester" ? 2 : 1,
            created_by: user?.id,
          })
          .select()
          .single();

        if (createPeriodError) {
          console.error(
            "[UnitDashboard] Error creating academic period:",
            createPeriodError,
          );
          Alert.alert(
            "Error",
            `Failed to create academic period: ${createPeriodError.message}`,
          );
          return;
        }

        console.log(
          "[UnitDashboard] Successfully created new period:",
          newPeriod.name,
        );
        periodIdToUse = newPeriod.id;

        // Refresh the academic info to get the updated period name
        await refresh();
      }

      // Persist the current period on student_academic_info so subsequent unit creations skip the modal.
      if (user?.id) {
        const { error: updatePeriodError } = await supabase
          .from("student_academic_info")
          .update({ current_period_id: periodIdToUse })
          .eq("user_id", user.id);

        if (updatePeriodError) {
          console.warn(
            "[UnitDashboard] Warning: failed to update student_academic_info.current_period_id:",
            updatePeriodError,
          );
        }
      }

      // Now create the unit with the new period
      const { data: unitData, error: unitError } = await supabase
        .from("units")
        .insert({
          name: newUnitName,
          code: newUnitCode.toUpperCase(),
          course_id: academicInfo.courseId,
          period_id: periodIdToUse,
        })
        .select()
        .single();

      if (unitError) {
        console.error("[UnitDashboard] Unit creation error:", unitError);

        if (
          unitError.code === "42501" ||
          unitError.message.includes("permission denied")
        ) {
          throw new Error(
            "Permission denied. Make sure you are a Class Representative for this course.",
          );
        }

        if (
          unitError.code === "23503" ||
          unitError.message.includes("foreign key constraint")
        ) {
          throw new Error(
            "Invalid academic period. Please try again or contact support.",
          );
        }

        throw unitError;
      }

      // Send notifications
      try {
        await sendUnitCreationNotification(
          unitData.id,
          academicInfo.courseId,
          newUnitName,
          user?.user_metadata?.full_name ||
            user?.email ||
            "Class Representative",
        );
      } catch (notificationError) {
        console.error(
          "Error sending unit creation notification:",
          notificationError,
        );
      }

      // Close both modals and reset
      setShowPeriodModal(false);
      setShowAddModal(false);
      setNewUnitName("");
      setNewUnitCode("");
      refresh();
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to create period and unit.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateUnit = async () => {
    if (!newUnitName.trim() || !newUnitCode.trim()) {
      Alert.alert("Error", "Please provide both a name and a code.");
      return;
    }

    if (!academicInfo?.courseId) {
      Alert.alert("Error", "Missing academic context (course).");
      return;
    }

    let periodIdToUse = academicInfo?.periodId;
    let periodNameToUse = academicInfo?.periodName ?? null;

    const lookupActivePeriodForCourse = async () => {
      // Primary lookup: active period matching course and academic joining year
      const periodQuery = supabase
        .from("academic_periods")
        .select("id, name")
        .eq("course_id", academicInfo.courseId)
        .eq("is_active", true)
        .order("sequence", { ascending: false });

      if (academicInfo.joiningYear) {
        periodQuery.eq("joining_year", academicInfo.joiningYear);
      }

      let { data: activePeriod, error: activePeriodError } = await periodQuery
        .limit(1)
        .maybeSingle();

      if (activePeriodError) {
        console.error(
          "[UnitDashboard] Error fetching active period fallback:",
          activePeriodError,
        );
        return null;
      }

      // If no active period found for joining year, fall back to any active period on course.
      if (!activePeriod && academicInfo.joiningYear) {
        const fallback = await supabase
          .from("academic_periods")
          .select("id, name")
          .eq("course_id", academicInfo.courseId)
          .eq("is_active", true)
          .order("sequence", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (fallback.error) {
          console.error(
            "[UnitDashboard] Fallback active period check failed:",
            fallback.error,
          );
          return null;
        }

        activePeriod = fallback.data;
      }

      // Final fallback: any period for the course.
      if (!activePeriod) {
        const anyPeriod = await supabase
          .from("academic_periods")
          .select("id, name")
          .eq("course_id", academicInfo.courseId)
          .order("sequence", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (anyPeriod.error) {
          console.error(
            "[UnitDashboard] Any period fallback check failed:",
            anyPeriod.error,
          );
          return null;
        }

        activePeriod = anyPeriod.data;
      }

      if (activePeriod) {
        periodIdToUse = activePeriod.id;
        periodNameToUse = activePeriod.name;
        console.log(
          "[UnitDashboard] Reusing active period from DB:",
          activePeriod.id,
        );

        if (user?.id) {
          const { error: updatePeriodError } = await supabase
            .from("student_academic_info")
            .update({ current_period_id: activePeriod.id })
            .eq("user_id", user.id);

          if (updatePeriodError) {
            console.warn(
              "[UnitDashboard] Warning: failed to sync current_period_id on student_academic_info:",
              updatePeriodError,
            );
          }
        }
      }

      return activePeriod;
    };

    if (periodIdToUse) {
      const { data: period, error: periodCheckError } = await supabase
        .from("academic_periods")
        .select("id, name")
        .eq("id", periodIdToUse)
        .maybeSingle();

      if (periodCheckError) {
        console.error(
          "[UnitDashboard] Error checking existing period:",
          periodCheckError,
        );
      }

      if (period) {
        periodIdToUse = period.id;
        periodNameToUse = period.name;
      } else {
        console.warn(
          "[UnitDashboard] Current period ID no longer exists, falling back to active period",
          periodIdToUse,
        );
        await lookupActivePeriodForCourse();
      }
    } else {
      console.log(
        "[UnitDashboard] academicInfo has no period, checking active period from database",
      );
      await lookupActivePeriodForCourse();
    }

    if (!periodIdToUse) {
      console.log(
        "[UnitDashboard] No period found or stale period ID, showing period creation modal",
      );

      setShowPeriodModal(true);
      return; // Don't proceed with unit creation yet
    }

    try {
      setIsSubmitting(true);

      console.log("[UnitDashboard] Creating unit with period:", periodIdToUse);

      const { data, error } = await supabase
        .from("units")
        .insert({
          name: newUnitName,
          code: newUnitCode.toUpperCase(),
          course_id: academicInfo.courseId,
          period_id: periodIdToUse,
        })
        .select()
        .single();

      if (error) {
        console.error("[UnitDashboard] Unit creation error:", error);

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

        throw error;
      }

      try {
        await sendUnitCreationNotification(
          data.id,
          academicInfo.courseId,
          newUnitName,
          user?.user_metadata?.full_name ||
            user?.email ||
            "Class Representative",
          periodNameToUse,
        );
      } catch (notificationError) {
        console.error(
          "Error sending unit creation notification:",
          notificationError,
        );
      }

      setShowAddModal(false);
      setNewUnitName("");
      setNewUnitCode("");
      refresh();
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to create unit.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient
        colors={["#000000", "#050f05", "#000000"]}
        style={styles.gradient}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <FadeIn delay={0} style={styles.header}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <View style={{ flex: 1 }}>
                {periodLabel ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>◈ {periodLabel}</Text>
                  </View>
                ) : null}
                <Text style={styles.title}>
                  {academicInfo?.courseName ?? "My Units"}
                </Text>
              </View>

              {viewingPeriodId && (
                <TouchableOpacity
                  style={styles.archiveBadge}
                  onPress={() => setViewingPeriodId(null)}
                >
                  <Text style={styles.archiveBadgeText}>EXIT ARCHIVE ✕</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.titleLine} />
            <Text style={styles.subtitle}>
              {loading
                ? "Loading units..."
                : error
                  ? error
                  : `${units.length} unit${units.length !== 1 ? "s" : ""} for this period`}
            </Text>
          </FadeIn>

          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator color="#10b981" />
            </View>
          ) : error ? (
            <View style={styles.centered}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={refresh}>
                <Text style={styles.retryText}>RETRY</Text>
              </TouchableOpacity>
            </View>
          ) : units.length === 0 ? (
            <View style={styles.centered}>
              <Text style={styles.emptyIcon}>◫</Text>
              <Text style={styles.emptyTitle}>No Units Yet</Text>
              <Text style={styles.emptyText}>
                Units will appear here once your Class Representative sets them
                up for this semester.
              </Text>
            </View>
          ) : (
            <FadeIn delay={100} style={styles.tree}>
              {units.map((unit) => {
                const isSelected = selectedUnit === unit.id;
                return (
                  <TouchableOpacity
                    key={unit.id}
                    style={[
                      styles.unitCard,
                      isSelected && styles.unitCardSelected,
                    ]}
                    onPress={() => {
                      setSelectedUnit(unit.id);
                      onSelectUnit(unit);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={styles.unitIcon}>
                      <Text style={styles.unitIconText}>◈</Text>
                    </View>
                    <View style={styles.unitInfo}>
                      <Text style={styles.unitName}>{unit.name}</Text>
                      <Text style={styles.unitCode}>{unit.code}</Text>
                    </View>
                    <Text
                      style={[
                        styles.unitArrow,
                        isSelected && styles.unitArrowSelected,
                      ]}
                    >
                      ›
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </FadeIn>
          )}

          <View style={{ height: 100 }} />
        </ScrollView>
      </LinearGradient>

      {/* ✅ FAB only shown after role is confirmed from DB */}
      {isClassRep && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setShowAddModal(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
      )}

      <Modal
        visible={showAddModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAddModal(false)}
      >
        <KeyboardAvoidingView behavior="padding" style={styles.modalOverlay}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Create New Unit</Text>

              <Text style={styles.label}>UNIT CODE</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., CSC 111"
                placeholderTextColor="#3a3a3a"
                value={newUnitCode}
                onChangeText={setNewUnitCode}
                autoCapitalize="characters"
              />

              <Text style={styles.label}>UNIT NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Introduction to Programming"
                placeholderTextColor="#3a3a3a"
                value={newUnitName}
                onChangeText={setNewUnitName}
              />

              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.modalButton, styles.cancelButton]}
                  onPress={() => setShowAddModal(false)}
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
                    <ActivityIndicator size="small" color="#000000" />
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
                placeholderTextColor="#3a3a3a"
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
                {[1, 2, 3, 4].map((year) => (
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
                      {year}
                      {year === 1
                        ? "st"
                        : year === 2
                          ? "nd"
                          : year === 3
                            ? "rd"
                            : "th"}{" "}
                      Year
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>SEMESTER</Text>
              <View style={styles.pickerContainer}>
                {["First Semester", "Second Semester"].map((semester) => (
                  <TouchableOpacity
                    key={semester}
                    style={[
                      styles.pickerOption,
                      currentSemester === semester &&
                        styles.pickerOptionSelected,
                    ]}
                    onPress={() => setCurrentSemester(semester)}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        currentSemester === semester &&
                          styles.pickerOptionTextSelected,
                      ]}
                    >
                      {semester}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.periodPreview}>
                <Text style={styles.periodPreviewLabel}>
                  Period will be created as:
                </Text>
                <Text style={styles.periodPreviewName}>
                  {intakeYear} {intakeMonth} Intake - {currentYear}
                  {currentYear === 1
                    ? "st"
                    : currentYear === 2
                      ? "nd"
                      : currentYear === 3
                        ? "rd"
                        : "th"}{" "}
                  Year - {currentSemester}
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
                  onPress={handleCreatePeriodAndUnit}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#000000" />
                  ) : (
                    <Text style={styles.submitButtonText}>
                      CREATE PERIOD & UNIT
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Unit detail screen ────────────────────────────────────────────────────────

function UnitDashboard({ unit, onBack }: { unit: Unit; onBack: () => void }) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient
        colors={["#000000", "#050f05", "#000000"]}
        style={styles.gradient}
      >
        <FadeIn delay={0} style={styles.dashHeader}>
          <TouchableOpacity style={styles.backButton} onPress={onBack}>
            <Text style={styles.backArrow}>←</Text>
            <Text style={styles.backText}>BACK TO UNITS</Text>
          </TouchableOpacity>

          <View style={styles.unitMeta}>
            <View style={styles.unitBadge}>
              <Text style={styles.unitBadgeText}>◈ {unit.code}</Text>
            </View>
          </View>
        </FadeIn>
        <Text style={styles.dashUnitName}>{unit.name}</Text>
        <View style={styles.unitLine} />
        <Text style={styles.unitSub}>Unit Channel</Text>

        <Tab.Navigator
          id="unit-tabs"
          screenOptions={{
            tabBarActiveTintColor: "#10b981",
            tabBarInactiveTintColor: "#3a3a3a",
            tabBarIndicatorStyle: { backgroundColor: "#10b981", height: 1 },
            tabBarStyle: {
              backgroundColor: "#080808",
              borderBottomWidth: 1,
              borderBottomColor: "#141414",
            },
            tabBarLabelStyle: {
              fontSize: 9,
              fontWeight: "700",
              letterSpacing: 1.5,
            },
          }}
        >
          <Tab.Screen
            name="Bulletin"
            children={() => <UnitBulletinTab unitId={unit.id} />}
          />
          <Tab.Screen
            name="Vault"
            children={() => <VaultTab unitId={unit.id} />}
          />
        </Tab.Navigator>
      </LinearGradient>
    </SafeAreaView>
  );
}

// ─── Root export ──────────────────────────────────────────────────────────────

export default function UnitExplorer() {
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);

  if (selectedUnit) {
    return (
      <UnitDashboard unit={selectedUnit} onBack={() => setSelectedUnit(null)} />
    );
  }

  return <CurrentUnitsView onSelectUnit={setSelectedUnit} />;
}

// Styles
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  gradient: { flex: 1 },
  grid: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.03,
  },
  header: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: "#ffffff",
  },
  periodLabel: {
    fontSize: 12,
    color: "#888888",
    marginTop: 4,
  },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#3b82f6",
    justifyContent: "center",
    alignItems: "center",
  },
  addButtonText: {
    fontSize: 20,
    color: "#ffffff",
    fontWeight: "600",
  },
  listContainer: {
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 48,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#ffffff",
    textAlign: "center",
    marginBottom: 8,
  },
  emptyDescription: {
    fontSize: 14,
    color: "#888888",
    textAlign: "center",
    lineHeight: 20,
  },
  errorContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 48,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#ef4444",
    textAlign: "center",
    marginBottom: 8,
  },
  errorDescription: {
    fontSize: 14,
    color: "#888888",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
  },
  retryButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: "#3b82f6",
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#ffffff",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.8)",
  },
  modalContent: {
    backgroundColor: "#1a1a1a",
    borderRadius: 16,
    padding: 24,
    width: "90%",
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#ffffff",
    marginBottom: 20,
  },
  input: {
    backgroundColor: "#2a2a2a",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: "#ffffff",
    marginBottom: 16,
  },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 24,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#444444",
    marginRight: 8,
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#888888",
    textAlign: "center",
  },
  createButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: "#3b82f6",
    marginLeft: 8,
  },
  createButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#ffffff",
    textAlign: "center",
  },
  // Additional missing styles
  gridLine: { width: 1, backgroundColor: "#222" },
  glow: { shadowColor: "#3b82f6", shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.3, shadowRadius: 8 },
  scroll: { flex: 1 },
  badge: { backgroundColor: "#3b82f6", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  badgeText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },
  archiveBadge: { backgroundColor: "#666" },
  archiveBadgeText: { color: "#ffffff", fontSize: 10 },
  titleLine: { height: 1, backgroundColor: "#333", marginVertical: 8 },
  subtitle: { color: "#888", fontSize: 14 },
  centered: { alignItems: "center" },
  errorText: { color: "#ef4444", textAlign: "center" },
  retryBtn: { backgroundColor: "#3b82f6", paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryText: { color: "#ffffff", fontWeight: "600" },
  emptyIcon: { fontSize: 48, color: "#666", marginBottom: 16 },
  emptyText: { color: "#888", textAlign: "center", fontSize: 16 },
  tree: { marginLeft: 16 },
  unitCard: { backgroundColor: "#1a1a1a", borderRadius: 12, padding: 16, marginBottom: 12 },
  unitCardSelected: { backgroundColor: "#2a2a2a", borderWidth: 1, borderColor: "#3b82f6" },
  unitIcon: { width: 40, height: 40, borderRadius: 8, backgroundColor: "#333", justifyContent: "center", alignItems: "center" },
  unitIconText: { color: "#ffffff", fontWeight: "700", fontSize: 16 },
  unitInfo: { flex: 1, marginLeft: 12 },
  unitName: { color: "#ffffff", fontSize: 16, fontWeight: "600" },
  unitCode: { color: "#888", fontSize: 12 },
  unitArrow: { color: "#666" },
  unitArrowSelected: { color: "#3b82f6" },
  fab: { position: "absolute", bottom: 24, right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: "#3b82f6", justifyContent: "center", alignItems: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4 },
  fabIcon: { color: "#ffffff", fontSize: 24 },
  label: { color: "#888", fontSize: 12, fontWeight: "600", marginBottom: 8 },
  modalButton: { flex: 1, paddingVertical: 12, borderRadius: 8 },
  submitButton: { backgroundColor: "#3b82f6" },
  submitButtonText: { color: "#ffffff", fontWeight: "600" },
  modalSubtitle: { color: "#888", textAlign: "center", marginBottom: 20 },
  pickerContainer: { marginBottom: 16 },
  pickerOption: { paddingVertical: 12, paddingHorizontal: 16, backgroundColor: "#1a1a1a", borderRadius: 8, marginBottom: 8 },
  pickerOptionSelected: { backgroundColor: "#3b82f6" },
  pickerOptionText: { color: "#ffffff", fontSize: 16 },
  pickerOptionTextSelected: { color: "#ffffff", fontWeight: "600" },
  periodPreview: { backgroundColor: "#1a1a1a", padding: 12, borderRadius: 8, marginTop: 16 },
  periodPreviewLabel: { color: "#888", fontSize: 12, marginBottom: 4 },
  periodPreviewName: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
  dashHeader: { flexDirection: "row", alignItems: "center", marginBottom: 20 },
  backButton: { flexDirection: "row", alignItems: "center" },
  backArrow: { color: "#ffffff", marginRight: 8 },
  backText: { color: "#ffffff", fontWeight: "600" },
  unitMeta: { flexDirection: "row", alignItems: "center", marginTop: 8 },
  unitBadge: { backgroundColor: "#3b82f6", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginRight: 8 },
  unitBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "600" },
  dashUnitName: { color: "#ffffff", fontSize: 20, fontWeight: "700" },
  unitLine: { height: 1, backgroundColor: "#333", marginVertical: 12 },
  unitSub: { color: "#888", fontSize: 14 },
});


