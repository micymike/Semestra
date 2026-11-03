import { UnitBulletinTab } from "@/components/tabs/unit-bulletin-tab";
import { VaultTab } from "@/components/tabs/vault-tab";
import { AITutorModal } from "@/components/ai/ai-tutor-modal";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useAuth } from "@/contexts/auth-context";
import { useActiveCourse } from "@/contexts/active-course-context";
import { useTheme } from "@/contexts/theme-context";
import { ArchiveMode, ArchiveModeService } from "@/lib/archive-mode-service";
import { BACKEND_URL } from "@/lib/api-config";
import { r2FileUploadService } from "@/lib/r2-file-upload";
import { PushNotificationService } from "@/lib/push-notification-service";
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase-client";
import { createMaterialTopTabNavigator } from "@react-navigation/material-top-tabs";
import { useFocusEffect } from "@react-navigation/native";
import * as DocumentPicker from "expo-document-picker";
import { LinearGradient } from "expo-linear-gradient";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Dimensions, InteractionManager, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Alert } from '@/lib/alert';
import { SafeAreaView } from "react-native-safe-area-context";

const { width } = Dimensions.get("window");
const Tab = createMaterialTopTabNavigator();

type Unit = {
  id: string;
  name: string;
  code: string;
  isArchived?: boolean;
};

type AcademicInfo = {
  courseId: string;
  courseName: string;
  currentYear?: number;
  joiningYear?: number;
  periodId?: string | null;
  periodName?: string | null;
};

// ─── Role check hook ──────────────────────────────────────────────────────────

function useIsClassRep(courseId?: string | null) {
  const { user } = useAuth();
  const [isClassRep, setIsClassRep] = useState(false);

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
        if (data?.role === "class_rep") setIsClassRep(true);
      });

    return () => { cancelled = true; };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !courseId) return;
    let cancelled = false;

    supabase
      .from("class_enrollments")
      .select("role")
      .eq("user_id", user.id)
      .eq("class_id", courseId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("[useIsClassRep] enrollments check failed:", error);
          return;
        }
        if (data?.role === "class_rep") setIsClassRep(true);
      });

    return () => { cancelled = true; };
  }, [user?.id, isClassRep]);

  return { isClassRep };
}

// ─── Data hook ────────────────────────────────────────────────────────────────

function useUserUnits(viewingPeriodId: string | null = null) {
  const { user } = useAuth();
  const { activeClassId } = useActiveCourse();
  const [units, setUnits] = useState<Unit[]>([]);
  const [academicInfo, setAcademicInfo] = useState<AcademicInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);


  useEffect(() => {
    if (!user) return;

    const loadFromCache = async () => {
      try {
        setUnits([]);
        setLoading(true);
        const cachedInfo = await storage.getData<AcademicInfo>("ACADEMIC_INFO");
        if (cachedInfo) setAcademicInfo(cachedInfo);
      } catch (e) {
        console.warn("Error loading from cache:", e);
      }
    };

    loadFromCache().then(() => {
      loadData(user.id, viewingPeriodId);
    });
  }, [user, viewingPeriodId, activeClassId]);

  const loadData = async (userId: string, targetPeriodId: string | null) => {
    let timeout: ReturnType<typeof setTimeout> | null = null;

    try {
      if (units.length === 0) setLoading(true);
      setError(null);

      timeout = setTimeout(() => {
        console.warn("[UnitDashboard] Load timeout - forcing complete");
        setLoading(false);
      }, 8000);

      console.log("[UnitDashboard] Starting data fetch for user:", userId);

      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      console.log("[UnitDashboard] User data query result:", { userData, userError });

      if (userError) {
        console.error("[UnitDashboard] User data query failed:", userError);
        throw new Error(`Failed to fetch user role: ${userError.message}`);
      }

      if (!userData) {
        console.error("[UnitDashboard] No user data found for ID:", userId);
        throw new Error("User not found in database");
      }

      const isUserClassRep = userData?.role === "class_rep";
      console.log("[UnitDashboard] User role determined:", { role: userData?.role, isClassRep: isUserClassRep });

      let info = null;
      let infoError = null;

      if (isUserClassRep) {
        console.log("[UnitDashboard] Fetching class enrollment for class rep...");
        // For class reps, get classes they're enrolled/assigned to through class_enrollments
        const { data: enrollmentData, error: enrollmentError } = await supabase
          .from("class_enrollments")
          .select("class_id")
          .eq("user_id", userId)
          .eq("is_active", true);
        
        console.log("[UnitDashboard] Class rep enrollment result:", { enrollmentData, enrollmentError });

        if (enrollmentError) {
          console.error("[UnitDashboard] Class rep enrollment query failed:", enrollmentError);
          infoError = enrollmentError;
        } else if (enrollmentData && enrollmentData.length > 0) {
          // Active course wins; fall back to first enrollment (legacy behavior)
          const wantedId = activeClassId && enrollmentData.some((e) => e.class_id === activeClassId)
            ? activeClassId
            : enrollmentData[0].class_id;
          const firstClassId = wantedId;
          const { data: classData, error: classError } = await supabase
            .from("classes")
            .select("id, course_name, name, code, faculty")
            .eq("id", firstClassId)
            .maybeSingle();
          
          console.log("[UnitDashboard] Class data query result:", { classData, classError });
          console.log("[UnitDashboard] Class rep enrolled in multiple classes, using first one:", {
            totalEnrollments: enrollmentData.length,
            selectedClassId: firstClassId,
            className: classData?.name
          });
          
          info = classData;
          infoError = classError;
        } else {
          console.warn("[UnitDashboard] Class rep not enrolled in any class:", userId);
          infoError = new Error("Class rep not enrolled in any class");
        }
      } else {
        console.log("[UnitDashboard] Fetching enrollment data for student...");
        // For students: same active-course rule; getUserClassEnrollments only
        // returns the latest enrollment, so re-resolve when another class is active.
        try {
          console.log("[UnitDashboard] Using InviteCodeService...");
          const { InviteCodeService } = await import('@/lib/invite-code-service');
          info = await InviteCodeService.getUserClassEnrollments(userId);

          if (activeClassId && (!info || info.id !== activeClassId)) {
            const { data: activeRow } = await supabase
              .from("classes")
              .select("id, code, name, course_name")
              .eq("id", activeClassId)
              .maybeSingle();
            if (activeRow) {
              console.log("[UnitDashboard] Using active class instead of latest enrollment:", activeRow);
              info = activeRow;
            }
          }
          
          console.log("[UnitDashboard] InviteCodeService result:", { info });
          
          // Transform the data to match expected format
          if (info) {
            console.log("[UnitDashboard] Getting additional academic info for student...");
            // Get additional academic info for students
            const { data: academicData, error: academicError } = await supabase
              .from("student_academic_info")
              .select("current_year, joining_year, current_period_id")
              .eq("user_id", userId)
              .maybeSingle();
            
            console.log("[UnitDashboard] Academic data query result:", { academicData, academicError });
            
            if (academicError) {
              console.error("[UnitDashboard] Academic data query failed:", academicError);
            }
            
            info = {
              course_id: info.id,
              course_name: info.name,
              course_code: info.code,
              ...academicData
            };
            
            console.log("[UnitDashboard] Transformed student info:", info);
          } else {
            console.warn("[UnitDashboard] No enrollment data found for student:", userId);
          }
        } catch (error) {
          console.error("[UnitDashboard] Error using InviteCodeService:", error);
          console.log("[UnitDashboard] Falling back to direct student_academic_info query...");
          // Fallback to direct query
          const { data: studentData, error: studentError } = await supabase
            .from("student_academic_info")
            .select("course_id, current_year, joining_year, current_period_id, course_name, course_code")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(1);
          
          console.log("[UnitDashboard] Direct student data query result:", { studentData, studentError });
          
          info = studentData && studentData.length > 0 ? studentData[0] : null;
          infoError = studentError;

          if (studentError) {
            console.error("[UnitDashboard] Direct student data query failed:", studentError);
          } else if (!info) {
            console.warn("[UnitDashboard] No student academic info found for user:", userId);
          }
        }
      }

      if (timeout) clearTimeout(timeout);
      if (infoError) throw infoError;
      if (!info) {
        setAcademicInfo(null);
        setUnits([]);
        setError(null);
        setLoading(false);
        return;
      }

      if (!info || typeof info !== "object" || !("course_name" in info)) {
        throw new Error("Invalid data format returned from query");
      }

      const validInfo = info as any;
      const courseName = validInfo.course_name || "My Course";
      let periodId: string | null = validInfo.current_period_id ?? null;
      let periodName: string | null = null;

      // Parse year info from class name when academic info is missing
      const parseYearLevelFromClassName = (className: string): number | null => {
        const yearMatch = className.match(/(\d+)(?:st|nd|rd|th)\s+Year/i);
        return yearMatch ? parseInt(yearMatch[1]) : null;
      };
      const parseIntakeYearFromClassName = (className: string): number | null => {
        const intakeMatch = className.match(/^(\d{4})\s/);
        return intakeMatch ? parseInt(intakeMatch[1]) : null;
      };

      const className = validInfo.name || validInfo.course_name;
      const parsedYearLevel = className ? parseYearLevelFromClassName(className) : null;
      const parsedIntakeYear = className ? parseIntakeYearFromClassName(className) : null;

      if (!validInfo.current_year && parsedYearLevel !== null) {
        validInfo.current_year = parsedYearLevel;
      }
      if (!validInfo.joining_year && (parsedIntakeYear ?? parsedYearLevel) !== null) {
        validInfo.joining_year = parsedIntakeYear ?? parsedYearLevel;
      }

      const resolveActivePeriod = async () => {
        // For class reps: resolve active period from academic_periods using class_id
        if (isUserClassRep) {
          const classIdForLookup = validInfo.id;
          if (!classIdForLookup) return null;

          const { data: activePeriod, error: activePeriodError } = await supabase
            .from("academic_periods")
            .select("id, name")
            .eq("class_id", classIdForLookup)
            .eq("is_active", true)
            .eq("is_archived", false)
            .order("sequence", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (activePeriodError) {
            console.error("[UnitDashboard] Error resolving class rep active period:", activePeriodError);
            return null;
          }

          if (activePeriod) {
            periodId = activePeriod.id;
            periodName = activePeriod.name;
            return activePeriod;
          }

          return null;
        }

        // For students: resolve from class_periods
        if (!validInfo.course_id || !validInfo.joining_year) {
          console.warn("[UnitDashboard] Missing course_id or joining_year for active period lookup");
          return null;
        }

        const { data: activePeriod, error: activePeriodError } = await supabase
          .from("class_periods")
          .select("id, name")
          .eq("class_id", validInfo.course_id)
          .eq("year", validInfo.joining_year)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();

        if (activePeriodError) {
          console.error("[UnitDashboard] Error resolving active period:", activePeriodError);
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
          console.warn("[UnitDashboard] current_period_id is stale; falling back to active period", periodId);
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

      const currentYear = parsedYearLevel ?? validInfo.current_year;
      const joiningYear = parsedIntakeYear ?? parsedYearLevel ?? validInfo.joining_year;

      console.log("[UnitDashboard] Parsed year info:", { 
        isUserClassRep, 
        className, 
        parsedYearLevel, 
        parsedIntakeYear, 
        currentYear, 
        joiningYear 
      });

      const newInfo: AcademicInfo = {
        courseId: isUserClassRep ? validInfo.id : validInfo.course_id,
        courseName,
        currentYear,
        joiningYear,
        periodId: activePeriodId,
        periodName: activePeriodName,
      };
      setAcademicInfo(newInfo);

      const { data: allUnits, error: unitErr } = await supabase
        .from("units")
        .select("id, name, code, class_id, course_id, period_id, is_active, created_at")
        .or(`class_id.eq.${newInfo.courseId},course_id.eq.${newInfo.courseId}`)
        .order("code");

      if (unitErr) throw unitErr;

      let fetchedUnits: Unit[] = [];
      if (allUnits) {
        const displayUnits = targetPeriodId ? allUnits : allUnits.filter((u) => u.is_active);
        if (activePeriodId) {
          // In normal mode: show ONLY units from the active period
          // In archive mode: show only units from the target archived period
          fetchedUnits = displayUnits.filter((u) => u.period_id === activePeriodId);
        } else if (!targetPeriodId) {
          // No period metadata (class never got a managed semester): dumping
          // everything mixes semesters (e.g. 2024SE11). Scope to the most
          // recent period by newest unit instead. Period-less units count as
          // current only if newer than that period — old orphans stay hidden.
          const dated = displayUnits.filter((u) => u.period_id);
          if (dated.length > 0) {
            let latestPid = dated[0].period_id as string;
            let latestTs = '';
            for (const u of dated) {
              const ts = (u as any).created_at ?? '';
              if (ts >= latestTs) {
                latestTs = ts;
                latestPid = u.period_id as string;
              }
            }
            fetchedUnits = displayUnits.filter(
              (u) => u.period_id === latestPid || (!u.period_id && ((u as any).created_at ?? '') >= latestTs),
            );
          } else {
            fetchedUnits = displayUnits;
          }
        } else {
          fetchedUnits = displayUnits;
        }
      }

      setUnits(fetchedUnits);
      if (!targetPeriodId) {
        await storage.saveData("USER_UNITS", fetchedUnits);
      }
      await storage.saveData("ACADEMIC_INFO", {
        ...newInfo,
        course: { id: newInfo.courseId, name: courseName, duration: 4 },
      });
    } catch (err: any) {
      console.error("Error loading unit dashboard:", err);
      setError("Failed to load units. Please try again.");
      const cachedInfo = await storage.getData<AcademicInfo>("ACADEMIC_INFO");
      if (cachedInfo) setAcademicInfo(cachedInfo);
      if (cachedInfo) setError(null);
    } finally {
      if (timeout) clearTimeout(timeout);
      setLoading(false);
    }
  };

  const refresh = () => {
    if (user) {
      setUnits([]);
      loadData(user.id, viewingPeriodId);
    }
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
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(tx, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY: tx }] }]}>
      {children}
    </Animated.View>
  );
}

// ─── Unit list screen ─────────────────────────────────────────────────────────

function CurrentUnitsView({ onSelectUnit }: { onSelectUnit: (unit: Unit) => void }) {
  const { palette, isDark } = useTheme();
  const router = useRouter();
  const { user, role, isEnrolled, loading: authLoading } = useAuth();
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const [archiveMode, setArchiveMode] = useState<ArchiveMode | null>(null);
  const viewingPeriodId = archiveMode?.periodId || null;
  const { units, academicInfo, loading, error, refresh } = useUserUnits(viewingPeriodId);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      ArchiveModeService.get().then((mode) => {
        if (mounted) setArchiveMode(mode);
      });
      return () => {
        mounted = false;
      };
    }, []),
  );

  const exitArchiveMode = async () => {
    await ArchiveModeService.exit();
    setArchiveMode(null);
    setSelectedUnit(null);
    refresh();
  };

  const { isClassRep } = useIsClassRep(academicInfo?.courseId);

  // Smart Upload state
  const [showSmartUploadModal, setShowSmartUploadModal] = useState(false);
  const [isSmartRouting, setIsSmartRouting] = useState(false);
  const [smartRoutes, setSmartRoutes] = useState<Array<{
    fileName: string;
    fileUri?: any;
    fileType?: string;
    fileSize?: number;
    unitId: string | null;
    unitName: string | null;
    unitCode?: string;
    confidence: number;
    reason: string;
    needsReview: boolean;
  }>>([]);
  const [smartUploadProgress, setSmartUploadProgress] = useState(0);
  const [smartUploadStage, setSmartUploadStage] = useState("");
  const [isSmartUploading, setIsSmartUploading] = useState(false);
  const [smartRoutingStage, setSmartRoutingStage] = useState("Analyzing files and routing to units...");
  // Set when the user taps Cancel mid-routing; checked between files.
  const smartCancelledRef = useRef(false);
  // Holds the in-flight routing request so Cancel can abort it immediately.
  const smartAbortRef = useRef<AbortController | null>(null);

  const handleSmartUpload = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "text/plain",
        ],
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      // Guard: one giant multipart + serial server-side extraction blocks the
      // JS thread on native (black screen → ANR). Fail fast with a clear message.
      // 100 MB matches the backend (FilesInterceptor) + nginx (client_max_body_size).
      const MAX_SMART_FILES = 10;
      const MAX_SMART_FILE_BYTES = 100 * 1024 * 1024;
      if (result.assets.length > MAX_SMART_FILES) {
        Alert.alert(
          "Too many files",
          `Smart Bulk Upload handles up to ${MAX_SMART_FILES} files at once. You selected ${result.assets.length} — split them into smaller batches.`,
        );
        return;
      }
      const oversized = result.assets.filter((a: any) => (a.size ?? 0) > MAX_SMART_FILE_BYTES);
      if (oversized.length > 0) {
        Alert.alert(
          "Files too large",
          `These files are over 100 MB and the server can't accept them:\n• ${oversized.map((a: any) => a.name).join("\n• ")}\n\nUpload a smaller file instead.`,
        );
        return;
      }

      if (units.length === 0) {
        Alert.alert("No units", "No units found for routing");
        return;
      }

      setIsSmartRouting(true);
      setShowSmartUploadModal(true);
      setSmartRoutingStage("Analyzing files and routing to units...");
      // Let the modal paint (backdrop + spinner compose) before the heavy
      // FormData build + upload starts. Without this yield the dark backdrop
      // freezes mid-compose: black screen → Android ANR.
      await InteractionManager.runAfterInteractions();
      await new Promise((r) => setTimeout(r, 100));

      const { data: { session } } = await supabase.auth.getSession();
      const accessToken = session?.access_token;
      if (!accessToken) {
        Alert.alert("Error", "Please sign in to use Smart Bulk Upload");
        setIsSmartRouting(false);
        setShowSmartUploadModal(false);
        return;
      }

      // Route ONE file per request: a single giant multipart (N files × tens
      // of MB) stalls the native bridge while building/sending and keeps the
      // server extracting serially for minutes with zero UI feedback — the
      // black screen → ANR. One file per request keeps every hop small, gives
      // per-file progress, and a single bad file can't kill the whole batch.
      // (Web could batch, but per-file keeps both platforms on one code path.)
      const FILE_TIMEOUT_MS = 180_000;
      const SMART_ROUTE_URL = `${BACKEND_URL}/file-extraction/smart-route`;
      const unitsPayload = JSON.stringify(units.map(u => ({ id: u.id, name: u.name, code: u.code })));
      const collectedRoutes: any[] = [];
      const collectedErrors: Array<{ fileName: string; error: string }> = [];
      smartCancelledRef.current = false;
      console.log(`[SmartUpload] Routing ${result.assets.length} file(s) one-by-one...`);

      for (let i = 0; i < result.assets.length; i++) {
        if (smartCancelledRef.current) {
          console.log("[SmartUpload] Cancelled by user.");
          break;
        }
        const asset = result.assets[i];
        setSmartRoutingStage(
          result.assets.length > 1
            ? `Analyzing file ${i + 1} of ${result.assets.length}: ${asset.name}`
            : "Analyzing files and routing to units...",
        );
        // Yield so the stage label paints before the next blocking upload.
        await new Promise((r) => setTimeout(r, 0));
        console.log(`[SmartUpload] (${i + 1}/${result.assets.length}) uploading ${asset.name} (${asset.size ?? "?"} bytes)`);

        const formData = new FormData();
        const fileObj = Platform.OS === "web"
          ? asset.file
          : { uri: asset.uri, name: asset.name, type: asset.mimeType || "application/octet-stream" };
        formData.append("files", fileObj as any);
        formData.append("units", unitsPayload);
        formData.append("userId", user?.id || "");

        const controller = new AbortController();
        smartAbortRef.current = controller;
        const timeout = setTimeout(() => controller.abort(), FILE_TIMEOUT_MS);
        try {
          const response = await fetch(SMART_ROUTE_URL, {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}` },
            body: formData,
            signal: controller.signal,
          });
          // A 413 (too large) or proxy error comes back as HTML, not JSON —
          // parse defensively so the user gets words, not "Unexpected token".
          const rawBody = await response.text();
          let data: any = null;
          try {
            data = JSON.parse(rawBody);
          } catch {
            throw new Error(
              response.status === 413
                ? "Server refused the file (too large). Try a smaller file."
                : `Server error (${response.status}). Please try again.`,
            );
          }
          if (!response.ok || !data.success) {
            throw new Error(data.error || data.message || `Routing failed (${response.status})`);
          }
          console.log(`[SmartUpload] (${i + 1}/${result.assets.length}) routed:`, JSON.stringify(data.routes || []));
          collectedRoutes.push(...(data.routes || []));
          if (Array.isArray(data.errors)) collectedErrors.push(...data.errors);
        } catch (fileErr: any) {
          console.error(`[SmartUpload] file ${i + 1} (${asset.name}) failed:`, fileErr);
          collectedErrors.push({
            fileName: asset.name,
            error: fileErr?.name === "AbortError"
              ? "Routing timed out (file too large or server busy)"
              : fileErr?.message || "Routing failed",
          });
        } finally {
          clearTimeout(timeout);
          if (smartAbortRef.current === controller) smartAbortRef.current = null;
        }
      }

      if (smartCancelledRef.current) {
        setIsSmartRouting(false);
        setShowSmartUploadModal(false);
        setSmartRoutes([]);
        return;
      }

      const data = { success: true, routes: collectedRoutes, errors: collectedErrors };
      if (collectedRoutes.length === 0) {
        throw new Error(
          collectedErrors.length > 0
            ? collectedErrors.map((e) => `• ${e.fileName}: ${e.error}`).join("\n")
            : "Routing failed",
        );
      }
      if (Array.isArray(data.errors) && data.errors.length > 0) {
        const detail = data.errors
          .map((e: any) => `• ${e.fileName || "file"}: ${e.error || "extraction failed"}`)
          .join("\n");
        Alert.alert("Some files were rejected", detail);
      }

      const routesWithFiles = (data.routes || []).map((r: any) => {
        // Match by fileName — the backend skips unprocessable files, so
        // routes[] can be shorter than assets[] and index-matching misaligns.
        const asset = result.assets.find((a: any) => a.name === r.fileName) ?? result.assets[0];
        return {
          ...r,
          fileUri: Platform.OS === "web" ? (asset as any)?.file : asset?.uri,
          fileType: asset?.mimeType,
          fileSize: asset?.size,
        };
      });

      setSmartRoutes(routesWithFiles);
      setIsSmartRouting(false);
    } catch (err) {
      console.error("Smart upload error:", err);
      Alert.alert("Error", `Auto-route failed: ${err instanceof Error ? err.message : "Unknown error"}`);
      setIsSmartRouting(false);
      setShowSmartUploadModal(false);
    }
  };

  const confirmSmartUpload = async () => {
    const matchedRoutes = smartRoutes.filter((r) => r.unitId && r.fileUri);
    const unmatchedRoutes = smartRoutes.filter((r) => !r.unitId && r.fileUri);

    let routesToUpload = matchedRoutes;

    if (unmatchedRoutes.length > 0) {
      const shouldUploadGeneral = await new Promise<boolean>((resolve) => {
        Alert.alert(
          "Unmatched notes",
          `${unmatchedRoutes.length} note${unmatchedRoutes.length > 1 ? "s" : ""} didn't match any unit. Upload to General?`,
          [
            { text: "Skip", style: "cancel", onPress: () => resolve(false) },
            { text: "Upload to General", onPress: () => resolve(true) },
          ],
        );
      });

      if (shouldUploadGeneral) {
        const { data: generalUnit } = await supabase
          .from("units")
          .select("id")
          .ilike("name", "General")
          .limit(1)
          .maybeSingle();

        if (generalUnit?.id) {
          routesToUpload = [...matchedRoutes, ...unmatchedRoutes.map((r) => ({ ...r, unitId: generalUnit.id, unitName: "General" }))];
        } else if (units.length > 0) {
          routesToUpload = [...matchedRoutes, ...unmatchedRoutes.map((r) => ({ ...r, unitId: units[0].id, unitName: units[0].name }))];
        } else {
          Alert.alert("No units available", "Could not find a unit to upload to.");
          return;
        }
      }
    }

    if (routesToUpload.length === 0) {
      Alert.alert("No files to upload", "Please review the routing suggestions");
      return;
    }

    setIsSmartUploading(true);
    setSmartUploadProgress(0);

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < routesToUpload.length; i++) {
      const route = routesToUpload[i];
      setSmartUploadStage(`Uploading ${i + 1}/${routesToUpload.length}: ${route.fileName}`);
      // Yield so the progress label paints between blocking native uploads.
      await new Promise((r) => setTimeout(r, 0));

      try {
        await r2FileUploadService.uploadFile(route.fileUri as any, {
          unitId: route.unitId!,
          fileName: route.fileName,
          contentType: route.fileType || "application/octet-stream",
          category: "NOTES",
        });
        succeeded++;
      } catch (err) {
        console.error(`Upload failed for ${route.fileName}:`, err);
        failed++;
      }

      setSmartUploadProgress(Math.round(((i + 1) / routesToUpload.length) * 100));
    }

    setIsSmartUploading(false);
    setSmartUploadStage("");

    if (failed === 0) {
      Alert.alert("Success", `${succeeded} files uploaded and routed successfully`);
    } else {
      Alert.alert("Partial success", `${succeeded} uploaded, ${failed} failed`);
    }

    setShowSmartUploadModal(false);
    setSmartRoutes([]);
    setSmartUploadProgress(0);
    refresh();
  };

  const [enrollmentWarning, setEnrollmentWarning] = useState<{
    daysLeft: number;
    studentCount: number;
    classCode?: string;
  } | null>(null);

  useEffect(() => {
    if (!academicInfo?.courseId || viewingPeriodId || !isClassRep) {
      setEnrollmentWarning(null);
      return;
    }

    let mounted = true;

    (async () => {
      try {
        const { data: classData, error: classError } = await supabase
          .from("classes")
          .select("created_at, code")
          .eq("id", academicInfo.courseId)
          .single();

        if (classError || !classData) {
          if (mounted) setEnrollmentWarning(null);
          return;
        }

        const { count, error: countError } = await supabase
          .from("class_enrollments")
          .select("user_id", { count: "exact", head: true })
          .eq("class_id", academicInfo.courseId)
          .eq("role", "student")
          .eq("is_active", true);

        if (countError) {
          if (mounted) setEnrollmentWarning(null);
          return;
        }

        const studentCount = count ?? 0;
        if (studentCount > 0) {
          if (mounted) setEnrollmentWarning(null);
          return;
        }

        const createdAt = new Date(classData.created_at);
        const daysSinceCreation = Math.floor(
          (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24),
        );
        const daysLeft = Math.max(0, 10 - daysSinceCreation);

        if (mounted) {
          setEnrollmentWarning({
            daysLeft,
            studentCount,
            classCode: classData.code || undefined,
          });
        }
      } catch {
        if (mounted) setEnrollmentWarning(null);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [academicInfo?.courseId, viewingPeriodId, isClassRep]);

  const [, setShowAddModal] = useState(false);
  const [, setShowPeriodModal] = useState(false);
  const [newUnitName, setNewUnitName] = useState("");
  const [newUnitCode, setNewUnitCode] = useState("");
  const [, setIsSubmitting] = useState(false);
  const [intakeYear] = useState(new Date().getFullYear());
  const [intakeMonth] = useState("September");
  const [currentYear] = useState(academicInfo?.currentYear ?? 1);
  const [currentSemester] = useState("1"); // Default to semester 1

  // Period label: "SEMESTER 1 · YEAR 2" style
  const periodLabel = academicInfo?.periodName
    ? `${(archiveMode?.periodName || academicInfo.periodName).toUpperCase()} · YEAR ${academicInfo.currentYear}`
    : academicInfo
    ? archiveMode?.periodName || `YEAR ${academicInfo.currentYear}`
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
        .from("class_enrollments")
        .select("user_id")
        .eq("class_id", courseId);

      if (enrollmentsError) {
        console.error("[UnitDashboard] Error fetching enrollments:", enrollmentsError);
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

      if (tokenError) console.error("[UnitDashboard] Error checking FCM tokens:", tokenError);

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
            }
          );
        } catch (pushError) {
          console.error("[UnitDashboard] Error sending push notifications:", pushError);
        }
      }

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
        console.error("[UnitDashboard] Error sending local notification:", localError);
      }
    } catch (error) {
      console.error("[UnitDashboard] Error sending unit creation notification:", error);
    }
  };

  const resolveUnitContext = async (): Promise<{ classId: string; courseId: string }> => {
    if (!academicInfo?.courseId) throw new Error("Missing academic context (course).");

    if (!isClassRep) {
      return { classId: academicInfo.courseId, courseId: academicInfo.courseId };
    }

    const { data: classData, error: classError } = await supabase
      .from("classes")
      .select("id, course_name")
      .eq("id", academicInfo.courseId)
      .maybeSingle();
    if (classError) throw classError;
    if (!classData?.course_name) throw new Error("This class is not linked to a course.");

    const { data: courseData, error: courseError } = await supabase
      .from("courses")
      .select("id")
      .eq("name", classData.course_name)
      .maybeSingle();
    if (courseError) throw courseError;
    if (!courseData?.id) throw new Error("This class is not linked to a course.");

    return { classId: classData.id, courseId: courseData.id };
  };

  const handleCreatePeriodAndUnit = async () => {
    if (!academicInfo?.courseId) {
      Alert.alert("Error", "Missing academic context (course).");
      return;
    }

    try {
      setIsSubmitting(true);

      const { classId, courseId } = await resolveUnitContext();

      const semesterNum = parseInt(currentSemester) || 1;
      const periodName = `Year ${currentYear} Semester ${semesterNum}`;
      const periodSlug = `year-${currentYear}-semester-${semesterNum}`;

      const periodQuery = supabase
        .from("academic_periods")
        .select("id, name")
        .or(`class_id.eq.${classId},course_id.eq.${courseId}`)
        .eq("name", periodName)
        .eq("is_active", true)
        .eq("is_archived", false);

      const { data: existingPeriod, error: findError } = await periodQuery.maybeSingle();

      if (findError) {
        Alert.alert("Error", `Failed to check existing period: ${findError.message}`);
        return;
      }

      let periodIdToUse: string;

      if (existingPeriod) {
        periodIdToUse = existingPeriod.id;
      } else {
        // Archive any other active periods for this class before creating a new one
        const { error: archiveError } = await supabase
          .from("academic_periods")
          .update({
            is_active: false,
            is_archived: true,
            end_date: new Date().toISOString().slice(0, 10),
          })
          .eq("class_id", classId)
          .eq("is_active", true);

        if (archiveError) {
          console.warn("[UnitDashboard] Failed to archive existing active periods:", archiveError.message);
        }

        const { data: newPeriod, error: createPeriodError } = await supabase
          .from("academic_periods")
          .insert({
            name: periodName,
            slug: periodSlug,
            class_id: classId,
            course_id: courseId,
            joining_year: intakeYear,
            intake_month: intakeMonth,
            current_year: currentYear,
            semester: periodName, // Store full name
            is_active: true,
            sequence: semesterNum,
            created_by: user?.id,
          })
          .select()
          .single();

        if (createPeriodError) {
          Alert.alert("Error", `Failed to create academic period: ${createPeriodError.message}`);
          return;
        }

        periodIdToUse = newPeriod.id;
        await refresh();
      }

      if (user?.id) {
        const { error: updatePeriodError } = await supabase
          .from("student_academic_info")
          .update({ current_period_id: periodIdToUse })
          .eq("user_id", user.id);

        if (updatePeriodError) {
          console.warn("[UnitDashboard] Warning: failed to update student_academic_info.current_period_id:", updatePeriodError);
        }
      }

      const { data: unitData, error: unitError } = await supabase
        .from("units")
        .insert({
          name: newUnitName,
          code: newUnitCode.toUpperCase(),
          class_id: classId,
          course_id: courseId,
          period_id: periodIdToUse,
        })
        .select()
        .single();

      if (unitError) {
        if (unitError.code === "42501" || unitError.message.includes("permission denied")) {
          throw new Error("Permission denied. Make sure you are a Class Representative for this course.");
        }
        if (unitError.code === "23503" || unitError.message.includes("foreign key constraint")) {
          throw new Error("Invalid academic period. Please try again or contact support.");
        }
        throw unitError;
      }

      try {
        await sendUnitCreationNotification(
          unitData.id,
          academicInfo.courseId,
          newUnitName,
          user?.user_metadata?.full_name || user?.email || "Class Representative"
        );
      } catch (notificationError) {
        console.error("Error sending unit creation notification:", notificationError);
      }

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

    const { classId, courseId } = await resolveUnitContext();
    let periodIdToUse = academicInfo?.periodId;
    let periodNameToUse = academicInfo?.periodName ?? null;

    const lookupActivePeriodForCourse = async () => {
      const periodQuery = supabase
        .from("academic_periods")
        .select("id, name")
        .or(`class_id.eq.${classId},course_id.eq.${courseId}`)
        .eq("is_active", true)
        .order("sequence", { ascending: false });

      if (academicInfo.joiningYear) periodQuery.eq("joining_year", academicInfo.joiningYear);

      let { data: activePeriod, error: activePeriodError } = await periodQuery.limit(1).maybeSingle();

      if (activePeriodError) {
        console.error("[UnitDashboard] Error fetching active period fallback:", activePeriodError);
        return null;
      }

      if (!activePeriod && academicInfo.joiningYear) {
        const fallback = await supabase
          .from("academic_periods")
          .select("id, name")
          .or(`class_id.eq.${classId},course_id.eq.${courseId}`)
          .eq("is_active", true)
          .order("sequence", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (fallback.error) {
          console.error("[UnitDashboard] Fallback active period check failed:", fallback.error);
          return null;
        }
        activePeriod = fallback.data;
      }

      if (!activePeriod) {
        const anyPeriod = await supabase
          .from("academic_periods")
          .select("id, name")
          .or(`class_id.eq.${classId},course_id.eq.${courseId}`)
          .order("sequence", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (anyPeriod.error) {
          console.error("[UnitDashboard] Any period fallback check failed:", anyPeriod.error);
          return null;
        }
        activePeriod = anyPeriod.data;
      }

      if (activePeriod) {
        periodIdToUse = activePeriod.id;
        periodNameToUse = activePeriod.name;

        if (user?.id) {
          const { error: updatePeriodError } = await supabase
            .from("student_academic_info")
            .update({ current_period_id: activePeriod.id })
            .eq("user_id", user.id);

          if (updatePeriodError) {
            console.warn("[UnitDashboard] Warning: failed to sync current_period_id:", updatePeriodError);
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
        console.error("[UnitDashboard] Error checking existing period:", periodCheckError);
      }

      if (period) {
        periodIdToUse = period.id;
        periodNameToUse = period.name;
      } else {
        console.warn("[UnitDashboard] Current period ID no longer exists, falling back:", periodIdToUse);
        await lookupActivePeriodForCourse();
      }
    } else {
      await lookupActivePeriodForCourse();
    }

    if (!periodIdToUse) {
      setShowPeriodModal(true);
      return;
    }

    try {
      setIsSubmitting(true);

      const { data, error } = await supabase
        .from("units")
        .insert({
          name: newUnitName,
          code: newUnitCode.toUpperCase(),
          class_id: classId,
          course_id: courseId,
          period_id: periodIdToUse,
        })
        .select()
        .single();

      if (error) {
        if (error.code === "42501" || error.message.includes("permission denied")) {
          throw new Error("Permission denied. Make sure you are a Class Representative for this course.");
        }
        if (error.code === "23503" || error.message.includes("foreign key constraint")) {
          throw new Error("Invalid academic period. Please try again or contact support.");
        }
        throw error;
      }

      try {
        await sendUnitCreationNotification(
          data.id,
          academicInfo.courseId,
          newUnitName,
          user?.user_metadata?.full_name || user?.email || "Class Representative",
          periodNameToUse
        );
      } catch (notificationError) {
        console.error("Error sending unit creation notification:", notificationError);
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
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      {/* Grid overlay */}
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      <LinearGradient colors={isDark ? ["#060D0C", "#0B1A17", "#060D0C"] : ["#FFFFFF", "#F0FDFA", "#FFFFFF"]} style={styles.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

          {/* ── Header ── */}
          <FadeIn delay={0} style={styles.header}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                {/* Period chip */}
                {periodLabel ? (
                  <View style={styles.periodChip}>
                    <Text style={styles.periodChipDot}>◈</Text>
                    <Text style={styles.periodChipText}>{periodLabel}</Text>
                  </View>
                ) : null}

                <Text style={[styles.title, { color: palette.text }]}>
                  {academicInfo?.courseName ?? "My Units"}
                </Text>
              </View>


              {viewingPeriodId && (
                <TouchableOpacity
                  style={styles.archiveBadge}
                  onPress={exitArchiveMode}
                >
                  <Text style={styles.archiveBadgeText}>EXIT ARCHIVE X</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Gradient divider */}
            <View style={styles.gradientDivider} />

            <Text style={[styles.subtitle, { color: palette.muted }]}>
              {loading
                ? "Loading units..."
                : error
                ? error
                : viewingPeriodId
                ? `${units.length} ARCHIVED UNIT${units.length !== 1 ? "S" : ""}`
                : `${units.length} UNIT${units.length !== 1 ? "S" : ""} THIS PERIOD`}
            </Text>

            {isClassRep && !viewingPeriodId && units.length > 0 && (
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderRadius: 12,
                  backgroundColor: "rgba(20,184,166,0.15)",
                  borderWidth: 1,
                  borderColor: "#99F6E4",
                  shadowColor: "#14B8A6",
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.2,
                  shadowRadius: 8,
                  elevation: 2,
                  marginTop: 12,
                  alignSelf: "flex-start",
                }}
                onPress={handleSmartUpload}
                activeOpacity={0.7}
              >
                <IconSymbol name="sparkles" size={16} color="#0F766E" />
                <View style={{ flexDirection: "column" }}>
                  <Text style={{ color: "#0F766E", fontSize: 13, fontWeight: "700", letterSpacing: 0.3 }}>
                    Smart Bulk Upload
                  </Text>
                  <Text style={{ color: "rgba(20,184,166,0.7)", fontSize: 9, fontWeight: "500", marginTop: 1 }}>
                    AI routes notes to units
                  </Text>
                </View>
              </TouchableOpacity>
            )}
          </FadeIn>

          {/* Enrollment warning banner */}
          {enrollmentWarning && !viewingPeriodId && (
            <FadeIn delay={200}>
              <View style={{
                marginHorizontal: 20,
                marginTop: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: enrollmentWarning.daysLeft > 0
                  ? 'rgba(245,158,11,0.3)'
                  : 'rgba(239,68,68,0.3)',
                backgroundColor: enrollmentWarning.daysLeft > 0
                  ? 'rgba(245,158,11,0.06)'
                  : 'rgba(239,68,68,0.06)',
                padding: 14,
                flexDirection: 'row',
                gap: 10,
                alignItems: 'flex-start',
              }}>
                <Text style={{ fontSize: 18 }}>
                  {enrollmentWarning.daysLeft > 0 ? '⏳' : '⚠️'}
                </Text>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{
                    color: enrollmentWarning.daysLeft > 0 ? '#f59e0b' : '#ef4444',
                    fontSize: 13,
                    fontWeight: '700',
                  }}>
                    {enrollmentWarning.daysLeft > 0
                      ? `No students yet \u2014 ${enrollmentWarning.daysLeft} day${enrollmentWarning.daysLeft !== 1 ? 's' : ''} until auto-close`
                      : 'This class has no students and is past the 10-day mark'}
                  </Text>
                  <Text style={{
                    color: palette.muted,
                    fontSize: 12,
                    lineHeight: 17,
                  }}>
                    {enrollmentWarning.daysLeft > 0
                      ? `Share your class code with classmates so they can join. Classes without any students after 10 days will be automatically closed to keep things tidy.`
                      : `Share your class code urgently. This class may be closed soon if no students join.`}
                  </Text>
                  {enrollmentWarning.classCode && (
                    <View style={{
                      flexDirection: 'row',
                      gap: 6,
                      marginTop: 6,
                      alignItems: 'center',
                    }}>
                      <Text style={{ color: palette.muted, fontSize: 11 }}>Class code:</Text>
                      <Text style={{
                        color: '#0F766E',
                        fontSize: 13,
                        fontWeight: '700',
                        letterSpacing: 1,
                      }}>
                        {enrollmentWarning.classCode}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </FadeIn>
          )}

          {/* ── States ── */}
          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator color="#0F766E" />
            </View>
          ) : !academicInfo ? (
            <FadeIn delay={100} style={styles.classAccessWrap}>
              <View style={styles.classAccessCard}>
                <Text style={styles.classAccessKicker}>OPTIONAL CLASS SETUP</Text>
                <Text style={[styles.classAccessTitle, { color: palette.text }]}>Connect your class when you need it</Text>
                <Text style={[styles.classAccessText, { color: palette.muted }]}>
                  You can keep using Study Hub and Account without a class. If your lecturer or class rep gave you a code, connect it here to unlock class units, announcements, and shared materials.
                </Text>
                <View style={styles.classAccessActions}>
                  <TouchableOpacity
                    style={styles.classAccessPrimary}
                    onPress={() => router.push("/class-management/role-selection-screen")}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.classAccessPrimaryText}>Join with class code</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.classAccessSecondary}
                    onPress={() => router.push("/class-management/class-creation-screen")}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.classAccessSecondaryText, { color: palette.muted }]}>Create a class</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.classAccessSecondary}
                    onPress={refresh}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.classAccessSecondaryText, { color: palette.muted }]}>Refresh status</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </FadeIn>
          ) : error ? (
            <View style={styles.centered}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={refresh}>
                <Text style={styles.retryText}>RETRY</Text>
              </TouchableOpacity>
            </View>
          ) : units.length === 0 ? (
            <View style={styles.centered}>
              <Text style={[styles.emptyIcon, { color: palette.muted }]}>◫</Text>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>{viewingPeriodId ? "Archive Empty" : academicInfo ? "Semester Ended" : "No Units Yet"}</Text>
              <Text style={[styles.emptyText, { color: palette.muted }]}>
                {viewingPeriodId
                  ? "No units were found for this archived semester."
                  : academicInfo
                  ? "Your class is on long holiday. Units will appear here when the next semester is opened."
                  : "Units will appear here once your Class Representative sets them up for this semester."}
              </Text>
            </View>
          ) : (
            /* ── Unit list ── */
            <FadeIn delay={100} style={styles.unitList}>
              <Text style={[styles.sectionLabel, { color: palette.muted }]}>ENROLLED UNITS</Text>
              {units.map((unit) => {
                const isSelected = selectedUnit === unit.id;
                return (
                  <TouchableOpacity
                    key={unit.id}
                    style={[styles.unitCard, { backgroundColor: palette.card, borderColor: palette.border }, isSelected && { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                    onPress={() => {
                      setSelectedUnit(unit.id);
                      onSelectUnit({ ...unit, isArchived: !!viewingPeriodId });
                    }}
                    activeOpacity={0.7}
                  >
                    {/* Left accent bar */}
                    <View style={[styles.accentBar, isSelected && styles.accentBarActive]} />

                    {/* Code block */}
                    <View style={[styles.codeBlock, isSelected && styles.codeBlockSelected]}>
                      <Text style={[styles.codeLabel, { color: palette.muted }]}>UNIT</Text>
                      <Text style={[styles.codeValue, { color: palette.primary }]}>{unit.code}</Text>
                    </View>

                    {/* Unit info */}
                    <View style={styles.unitInfo}>
                      <Text style={[styles.unitName, { color: palette.text }]} numberOfLines={1}>
                        {unit.name}
                      </Text>
                      <Text style={[styles.unitMeta, { color: palette.muted }]}>{viewingPeriodId ? "Read-only archive" : "Core · Current Period"}</Text>
                    </View>

                    {/* Select status */}
                    <Text style={[styles.selectLabel, { color: palette.muted }, isSelected && styles.selectLabelActive]}>
                      {isSelected ? "SELECTED" : "SELECT"}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </FadeIn>
          )}
          
          <View style={{ height: 100 }} />
        </ScrollView>
      </LinearGradient>

      {/* FAB — only shown after role confirmed from DB */}
      {isClassRep && !viewingPeriodId && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push("/unit/import-units")}
          activeOpacity={0.8}
        >
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
      )}

      {/* ── Smart Bulk Upload Modal ─────────────────────────────────────────── */}
      <Modal visible={showSmartUploadModal} transparent animationType="slide">
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", padding: 20 }}>
          <View style={{ backgroundColor: palette.card, borderRadius: 16, borderWidth: 1, borderColor: palette.tintBorder, maxHeight: "85%", padding: 20 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "rgba(20,184,166,0.12)", alignItems: "center", justifyContent: "center" }}>
                <IconSymbol name="sparkles" size={18} color="#0F766E" />
              </View>
              <View style={{ flexDirection: "column" }}>
                <Text style={{ color: palette.text, fontSize: 17, fontWeight: "700" }}>Smart Bulk Upload</Text>
                <Text style={{ color: palette.muted, fontSize: 11, marginTop: 1 }}>AI analyzes your notes and routes each file to the matching unit</Text>
              </View>
            </View>
            <View style={{ height: 1, backgroundColor: palette.border, marginVertical: 12 }} />

            {isSmartRouting && (
              <View style={{ padding: 30, alignItems: "center" }}>
                <ActivityIndicator size="large" color="#0F766E" />
                <Text style={{ color: palette.muted, marginTop: 12, fontSize: 13 }}>
                  {smartRoutingStage}
                </Text>
                <TouchableOpacity
                  style={{ marginTop: 16, paddingVertical: 10, paddingHorizontal: 24, borderRadius: 10, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card }}
                  onPress={() => {
                    smartCancelledRef.current = true;
                    smartAbortRef.current?.abort();
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: palette.muted, fontSize: 13, fontWeight: "600" }}>Cancel</Text>
                </TouchableOpacity>
              </View>
            )}

            {!isSmartRouting && isSmartUploading && (
              <View style={{ padding: 30, alignItems: "center" }}>
                <ActivityIndicator size="large" color="#0F766E" />
                <Text style={{ color: palette.muted, marginTop: 12, fontSize: 13 }}>
                  {smartUploadStage}
                </Text>
                <View style={{ width: "100%", height: 4, backgroundColor: "#FFFFFF", borderRadius: 2, marginTop: 16 }}>
                  <View style={{ width: `${smartUploadProgress}%`, height: 4, backgroundColor: "#14B8A6", borderRadius: 2 }} />
                </View>
              </View>
            )}

            {!isSmartRouting && !isSmartUploading && smartRoutes.length > 0 && (
              <>
                <Text style={{ color: "#4B5563", fontSize: 12, marginBottom: 12 }}>
                  Review the routing suggestions below.
                </Text>
                <ScrollView style={{ maxHeight: 400 }}>
                  {smartRoutes.map((route, i) => (
                    <View key={i} style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      backgroundColor: route.needsReview ? "rgba(245,158,11,0.06)" : "rgba(20,184,166,0.06)",
                      borderRadius: 10,
                      marginBottom: 8,
                      borderWidth: 1,
                      borderColor: route.needsReview ? "rgba(245,158,11,0.15)" : "rgba(20,184,166,0.15)",
                    }}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={{ color: palette.text, fontSize: 13, fontWeight: "600" }} numberOfLines={1}>
                          {route.fileName}
                        </Text>
                        <Text style={{ color: route.unitId ? "#14B8A6" : "#f59e0b", fontSize: 11, marginTop: 2 }}>
                          {route.unitName ? `${route.unitCode ? route.unitCode + " - " : ""}${route.unitName}` : "Needs review"}
                          {"  "}({Math.round(route.confidence * 100)}% match)
                        </Text>
                        {route.reason && (
                          <Text style={{ color: palette.muted, fontSize: 10, marginTop: 1 }} numberOfLines={1}>
                            {route.reason}
                          </Text>
                        )}
                      </View>
                      {route.needsReview && (
                        <IconSymbol name="exclamationmark.triangle" size={14} color="#f59e0b" />
                      )}
                      {!route.needsReview && route.unitId && (
                        <IconSymbol name="checkmark.circle.fill" size={14} color="#0F766E" />
                      )}
                    </View>
                  ))}
                </ScrollView>
                <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                  <TouchableOpacity
                    style={{ flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, alignItems: "center" }}
                    onPress={() => { setShowSmartUploadModal(false); setSmartRoutes([]); }}
                  >
                    <Text style={{ color: palette.muted, fontSize: 13, fontWeight: "600" }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{ flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: "#14B8A6", alignItems: "center" }}
                    onPress={confirmSmartUpload}
                  >
                    <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>
                      Upload {smartRoutes.filter(r => r.unitId).length} files
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {!isSmartRouting && !isSmartUploading && smartRoutes.length === 0 && (
              <View style={{ padding: 30, alignItems: "center" }}>
                <Text style={{ color: palette.muted, fontSize: 13 }}>No files could be routed</Text>
                <TouchableOpacity
                  style={{ marginTop: 16, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border }}
                  onPress={() => { setShowSmartUploadModal(false); }}
                >
                  <Text style={{ color: "#0F766E", fontSize: 13 }}>Close</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Unit detail screen ────────────────────────────────────────────────────────

function UnitDashboard({ unit, onBack }: { unit: Unit; onBack: () => void }) {
  const { palette: _pal2, isDark: _dark2 } = useTheme();
  const [showAITutor, setShowAITutor] = useState(false);
  const isWeb = Platform.OS === "web";
  // Web: keep header in the same centered column as the vault content
  // so it doesn't stretch edge-to-edge on desktop.
  const webShell = isWeb
    ? { width: "100%" as const, maxWidth: 1024, alignSelf: "center" as const }
    : undefined;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: _pal2.bg }]}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      <LinearGradient colors={_dark2 ? ["#060D0C", "#0B1A17", "#060D0C"] : ["#FFFFFF", "#F0FDFA", "#FFFFFF"]} style={styles.gradient}>
        <View style={webShell}>
        <FadeIn delay={0} style={styles.dashHeaderWrap}>
          {/* Back button */}
          <TouchableOpacity style={styles.backButton} onPress={onBack}>
            <Text style={styles.backArrow}>←</Text>
            <Text style={[styles.backText, { color: _pal2.muted }]}>BACK TO UNITS</Text>
          </TouchableOpacity>

          {/* Unit code chip */}
          <View style={styles.dashCodeChip}>
            <Text style={styles.dashCodeChipText}>◈ {unit.code}</Text>
          </View>
        </FadeIn>

        <Text style={[styles.dashUnitName, { color: _pal2.text }]}>{unit.name}</Text>
        <TouchableOpacity
          style={[styles.aiTutorHeaderBtn, styles.dashTutorBtn, isWeb && { alignSelf: "flex-start", marginLeft: 24 }]}
          onPress={() => setShowAITutor(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.aiTutorHeaderText}>AI TUTOR</Text>
        </TouchableOpacity>
        <View style={[styles.dashDivider, isWeb && { marginHorizontal: 16 }]} />
        <Text style={[styles.dashSubLabel, { color: _pal2.muted }]}>Unit Channel</Text>
        </View>

        <Tab.Navigator
          id="unit-tabs"
          screenOptions={{
            tabBarActiveTintColor: "#14B8A6",
            tabBarInactiveTintColor: "#3a3a3a",
            tabBarIndicatorStyle: { backgroundColor: "#14B8A6", height: 1 },
            tabBarStyle: {
              backgroundColor: "#FFFFFF",
              borderBottomWidth: 1,
              borderBottomColor: "#E5E7EB",
            },
            tabBarLabelStyle: {
              fontSize: 9,
              fontWeight: "700",
              letterSpacing: 1.5,
            },
          }}
        >
          <Tab.Screen name="Bulletin" children={() => <UnitBulletinTab unitId={unit.id} readOnly={!!unit.isArchived} />} />
          <Tab.Screen name="Vault" children={() => <VaultTab unitId={unit.id} readOnly={!!unit.isArchived} />} />
        </Tab.Navigator>
      </LinearGradient>
      <AITutorModal
        isVisible={showAITutor}
        onClose={() => setShowAITutor(false)}
        unitName={unit.name}
        unitId={unit.id}
      />
    </SafeAreaView>
  );
}

// ─── Root export ──────────────────────────────────────────────────────────────

export default function UnitExplorer() {
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);

  if (selectedUnit) {
    return <UnitDashboard unit={selectedUnit} onBack={() => setSelectedUnit(null)} />;
  }

  return <CurrentUnitsView onSelectUnit={setSelectedUnit} />;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  // ── Layout
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  gradient: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 40 },

  // ── Grid overlay
  grid: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.03 },
  gridLine: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: "#ffffff" },

  // ── Header
  header: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 10 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  aiTutorHeaderBtn: {
    borderWidth: 0.5,
    borderColor: "#99F6E4",
    backgroundColor: "rgba(20,184,166,0.08)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  aiTutorHeaderText: {
    color: "#0F766E",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  dashTutorBtn: {
    alignSelf: "center",
    marginTop: 10,
    marginBottom: 4,
  },

  // Period chip — small bordered pill
  periodChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    borderWidth: 0.5,
    borderColor: "#99F6E4",
    backgroundColor: "rgba(20,184,166,0.08)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
    marginBottom: 10,
  },
  periodChipDot: { fontSize: 8, color: "#0F766E" },
  periodChipText: { fontSize: 10, fontWeight: "700", color: "#0F766E", letterSpacing: 1.8 },

  // Course title
  title: { fontSize: 28, fontWeight: "800", color: "#11181C", letterSpacing: -0.6, lineHeight: 34 },

  // Gradient divider
  gradientDivider: {
    height: 0.5,
    backgroundColor: "rgba(20,184,166,0.35)",
    marginTop: 20,
    marginBottom: 12,
  },

  subtitle: { fontSize: 11, color: "#4B5563", letterSpacing: 0.8, fontWeight: "600" },

  // Archive exit badge
  archiveBadge: {
    borderWidth: 0.5,
    borderColor: "#E5E7EB",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  archiveBadgeText: { color: "#4B5563", fontSize: 9, fontWeight: "700", letterSpacing: 1.5 },

  // ── States
  centered: { alignItems: "center", paddingTop: 60, paddingHorizontal: 32 },
  errorText: { color: "#ef4444", textAlign: "center", fontSize: 14, marginBottom: 16 },
  retryBtn: { borderWidth: 0.5, borderColor: "#14B8A6", paddingHorizontal: 20, paddingVertical: 8, borderRadius: 2 },
  retryText: { color: "#0F766E", fontWeight: "700", fontSize: 11, letterSpacing: 1.5 },
  emptyIcon: { fontSize: 36, color: "#4B5563", marginBottom: 14 },
  emptyTitle: { fontSize: 16, fontWeight: "600", color: "#11181C", marginBottom: 8 },
  emptyText: { color: "#4B5563", textAlign: "center", fontSize: 13, lineHeight: 20 },
  classAccessWrap: { paddingHorizontal: 24, paddingTop: 24 },
  classAccessCard: {
    borderWidth: 1,
    borderColor: "#99F6E4",
    backgroundColor: "rgba(20,184,166,0.06)",
    borderRadius: 18,
    padding: 20,
  },
  classAccessKicker: {
    color: "#0F766E",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 10,
  },
  classAccessTitle: {
    color: "#11181C",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -0.6,
    marginBottom: 10,
  },
  classAccessText: {
    color: "#4B5563",
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 18,
  },
  classAccessActions: { gap: 10 },
  classAccessPrimary: {
    backgroundColor: "#14B8A6",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  classAccessPrimaryText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },
  classAccessSecondary: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  classAccessSecondaryText: {
    color: "#4B5563",
    fontSize: 12,
    fontWeight: "800",
  },

  // ── Unit list
  unitList: { paddingHorizontal: 24, paddingTop: 20 },
  sectionLabel: {
    fontSize: 9,
    color: "#4B5563",
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 10,
  },

  // ── Unit card — horizontal layout
  unitCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 0.5,
    borderColor: "#99F6E4",
    borderRadius: 3,
    marginBottom: 8,
    overflow: "hidden",
    backgroundColor: "#F9FAFB",
  },
  unitCardSelected: {
    borderColor: "#99F6E4",
    backgroundColor: "rgba(20,184,166,0.05)",
  },

  // Left accent bar (2px, only visible when selected)
  accentBar: { width: 2, alignSelf: "stretch", backgroundColor: "transparent" },
  accentBarActive: { backgroundColor: "#14B8A6" },

  // Code block — square left column
  codeBlock: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 0.5,
    borderRightColor: "#99F6E4",
    gap: 3,
  },
  codeBlockSelected: { borderRightColor: "#99F6E4" },
  codeLabel: { fontSize: 8, color: "#2a5040", fontWeight: "700", letterSpacing: 1.5 },
  codeValue: { fontSize: 10, fontWeight: "700", color: "#0F766E", letterSpacing: 0.5, textAlign: "center" },

  // Unit info — center column
  unitInfo: { flex: 1, paddingHorizontal: 14, paddingVertical: 16 },
  unitName: { fontSize: 14, fontWeight: "600", color: "#11181C", marginBottom: 4 },
  unitMeta: { fontSize: 11, color: "#4B5563", letterSpacing: 0.3 },

  // Select label — right column
  selectLabel: {
    fontSize: 9,
    color: "#4B5563",
    fontWeight: "700",
    letterSpacing: 1.5,
    paddingRight: 16,
  },
  selectLabelActive: { color: "#0F766E" },

  // ── FAB
  fab: {
    position: "absolute",
    bottom: 28,
    right: 24,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#14B8A6",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#14B8A6",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
  fabIcon: { color: "#11181C", fontSize: 22, fontWeight: "300", lineHeight: 26 },

  // ── Unit detail (UnitDashboard)
  dashHeaderWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 12,
  },
  backButton: { flexDirection: "row", alignItems: "center", gap: 8 },
  backArrow: { color: "#0F766E", fontSize: 16 },
  backText: { color: "#4B5563", fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  dashCodeChip: {
    borderWidth: 0.5,
    borderColor: "#99F6E4",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  dashCodeChipText: { fontSize: 10, color: "#0F766E", fontWeight: "700", letterSpacing: 1.5 },
  dashUnitName: {
    fontSize: 20,
    fontWeight: "700",
    color: "#11181C",
    paddingHorizontal: 24,
    letterSpacing: -0.3,
    textTransform: "capitalize",
  },
  dashDivider: {
    height: 0.5,
    backgroundColor: "rgba(20,184,166,0.2)",
    marginHorizontal: 24,
    marginTop: 12,
    marginBottom: 6,
  },
  dashSubLabel: {
    fontSize: 11,
    color: "#4B5563",
    paddingHorizontal: 24,
    letterSpacing: 0.5,
    marginBottom: 16,
  },

  // ── Modal (kept for modal logic compatibility)
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.85)",
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 4,
    width: "90%",
    maxWidth: 420,
    overflow: "hidden",
    borderWidth: 0.5,
    borderColor: "#99F6E4",
  },
  modalHeader: {
    padding: 24,
    alignItems: "center",
    borderBottomWidth: 0.5,
    borderBottomColor: "#99F6E4",
  },
  modalIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 2,
    borderWidth: 0.5,
    borderColor: "#99F6E4",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
  },
  modalIcon: { fontSize: 22, fontWeight: "700", color: "#0F766E" },
  modalTitle: { fontSize: 18, fontWeight: "700", color: "#11181C", marginBottom: 6, textAlign: "center" },
  modalSubtitle: { fontSize: 13, color: "#4B5563", textAlign: "center", lineHeight: 20 },
  modalBody: { padding: 24 },
  inputGroup: { marginBottom: 16 },
  label: { fontSize: 9, color: "#4B5563", fontWeight: "700", letterSpacing: 1.8, marginBottom: 8 },
  input: {
    backgroundColor: "#FFFFFF",
    borderRadius: 2,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#11181C",
    borderWidth: 0.5,
    borderColor: "#99F6E4",
  },
  modalButtons: { flexDirection: "row", gap: 8, marginTop: 20 },
  cancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 2,
    borderWidth: 0.5,
    borderColor: "#E5E7EB",
    alignItems: "center",
  },
  cancelButtonText: { fontSize: 12, fontWeight: "700", color: "#4B5563", letterSpacing: 1 },
  createButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 2,
    backgroundColor: "#14B8A6",
    alignItems: "center",
  },
  createButtonText: { fontSize: 12, fontWeight: "700", color: "#FFFFFF", letterSpacing: 1 },

  // Picker (period modal)
  pickerContainer: { marginBottom: 16 },
  pickerOption: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 0.5,
    borderColor: "#E5E7EB",
    borderRadius: 2,
    marginBottom: 6,
  },
  pickerOptionSelected: { borderColor: "#99F6E4", backgroundColor: "rgba(20,184,166,0.06)" },
  pickerOptionText: { color: "#4B5563", fontSize: 14 },
  pickerOptionTextSelected: { color: "#0F766E", fontWeight: "600" },
  periodPreview: {
    borderWidth: 0.5,
    borderColor: "#99F6E4",
    padding: 12,
    borderRadius: 2,
    marginTop: 12,
  },
  periodPreviewLabel: { color: "#4B5563", fontSize: 9, fontWeight: "700", letterSpacing: 1.5, marginBottom: 4 },
  periodPreviewName: { color: "#11181C", fontSize: 13, fontWeight: "600" },
  submitButton: { backgroundColor: "#14B8A6" },
  submitButtonText: { color: "#FFFFFF", fontWeight: "700", letterSpacing: 1, fontSize: 12 },
  modalButton: { flex: 1, paddingVertical: 12, borderRadius: 2, alignItems: "center" },
  inputContainer: { position: "relative" },
  inputIcon: {
    position: "absolute",
    right: 12,
    top: "50%",
    marginTop: -10,
    width: 20,
    height: 20,
    borderRadius: 1,
    borderWidth: 0.5,
    borderColor: "#99F6E4",
    justifyContent: "center",
    alignItems: "center",
  },
  inputIconText: { fontSize: 10, fontWeight: "700", color: "#0F766E" },
});
