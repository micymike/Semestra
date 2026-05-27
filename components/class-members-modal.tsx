import { supabase } from "@/lib/supabase-client";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";

interface Member {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  joined_at: string;
}

interface ClassMembersModalProps {
  visible: boolean;
  onClose: () => void;
  classId: string;
  className: string;
}

export function ClassMembersModal({
  visible,
  onClose,
  classId,
  className,
}: ClassMembersModalProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const slideAnim = useRef(new Animated.Value(400)).current;

  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 65,
        friction: 11,
        useNativeDriver: true,
      }).start();
      fetchMembers();
    } else {
      slideAnim.setValue(400);
    }
  }, [visible]);

  const fetchMembers = async () => {
    setLoading(true);
    try {
      const { data: enrollments, error: enrollErr } = await supabase
        .from("class_enrollments")
        .select("user_id, role, joined_at")
        .eq("class_id", classId)
        .eq("is_active", true)
        .order("joined_at", { ascending: false });

      if (enrollErr) throw enrollErr;
      if (!enrollments || enrollments.length === 0) {
        setMembers([]);
        return;
      }

      const userIds = enrollments.map((e: any) => e.user_id);
      const { data: users, error: usersErr } = await supabase
        .from("users")
        .select("id, email, full_name")
        .in("id", userIds);

      if (usersErr) throw usersErr;

      const userMap = new Map((users || []).map((u: any) => [u.id, u]));
      const mapped: Member[] = enrollments.map((e: any) => {
        const u = userMap.get(e.user_id) || {};
        return {
          id: e.user_id,
          email: u.email || "unknown",
          full_name: u.full_name || null,
          role: e.role || "student",
          joined_at: e.joined_at,
        };
      });

      setMembers(mapped);
    } catch (err) {
      console.error("[ClassMembers] Failed to fetch:", err);
    } finally {
      setLoading(false);
    }
  };

  const filtered = search.trim()
    ? members.filter(
        (m) =>
          m.full_name?.toLowerCase().includes(search.toLowerCase()) ||
          m.email.toLowerCase().includes(search.toLowerCase()),
      )
    : members;

  const copyAllEmails = () => {
    const emails = members.map((m) => m.email).join(", ");
    Clipboard.setStringAsync(emails);
  };

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />

        <Animated.View style={[styles.sheet, { transform: [{ translateY: slideAnim }] }]}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View>
              <Text style={styles.headerBadge}>◉ CLASS ROSTER</Text>
              <Text style={styles.headerTitle} numberOfLines={1}>{className}</Text>
              <Text style={styles.headerCount}>
                {loading ? "Loading..." : `${members.length} member${members.length !== 1 ? "s" : ""}`}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          {members.length > 0 && (
            <TouchableOpacity style={styles.copyBtn} onPress={copyAllEmails} activeOpacity={0.8}>
              <Text style={styles.copyBtnText}>📋 Copy all emails</Text>
            </TouchableOpacity>
          )}

          <View style={styles.searchWrap}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search members..."
              placeholderTextColor="#2a2a2a"
              value={search}
              onChangeText={setSearch}
            />
          </View>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {loading ? (
              <View style={styles.center}>
                <Text style={styles.loadingText}>Loading...</Text>
              </View>
            ) : filtered.length === 0 ? (
              <View style={styles.center}>
                <Text style={styles.emptyText}>
                  {search ? "No members match your search" : "No members found"}
                </Text>
              </View>
            ) : (
              filtered.map((member) => (
                <View key={member.id} style={styles.memberCard}>
                  <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>
                      {(member.full_name || member.email)[0].toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.memberInfo}>
                    <Text style={styles.memberName} numberOfLines={1}>
                      {member.full_name || "Unnamed"}
                    </Text>
                    <Text style={styles.memberEmail} numberOfLines={1}>
                      {member.email}
                    </Text>
                  </View>
                  <View style={styles.memberRole}>
                    <Text style={styles.memberRoleText}>
                      {member.role === "class_rep" ? "REP" : member.role === "lecturer" ? "LEC" : "STU"}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const { width } = Dimensions.get("window");
const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  sheet: {
    height: Dimensions.get("window").height * 0.82,
    backgroundColor: "#080808",
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    borderTopWidth: 1,
    borderColor: "#141414",
    overflow: "hidden",
  },
  handle: {
    width: 32,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#1e1e1e",
    alignSelf: "center",
    marginTop: 12,
    marginBottom: 8,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  headerBadge: {
    fontSize: 9,
    color: "#10b981",
    fontWeight: "700",
    letterSpacing: 2.5,
    marginBottom: 4,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: -0.5,
    marginBottom: 2,
  },
  headerCount: {
    fontSize: 11,
    color: "#4a4a4a",
    fontWeight: "600",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: "#1e1e1e",
    backgroundColor: "#0a0a0a",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  closeBtnText: {
    fontSize: 12,
    color: "#4a4a4a",
    fontWeight: "700",
  },
  copyBtn: {
    marginHorizontal: 20,
    marginBottom: 8,
    backgroundColor: "rgba(16,185,129,0.08)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)",
    paddingVertical: 8,
    borderRadius: 2,
    alignItems: "center",
  },
  copyBtnText: {
    fontSize: 11,
    color: "#10b981",
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  searchWrap: {
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  searchInput: {
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#181818",
    borderRadius: 2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: "#ffffff",
    fontSize: 12,
  },
  list: {
    flex: 1,
    paddingHorizontal: 20,
  },
  listContent: {
    paddingBottom: 24,
    gap: 6,
  },
  center: {
    paddingVertical: 40,
    alignItems: "center",
  },
  loadingText: {
    fontSize: 12,
    color: "#4a4a4a",
    fontWeight: "600",
  },
  emptyText: {
    fontSize: 12,
    color: "#3a3a3a",
    fontWeight: "600",
  },
  memberCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#141414",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 2,
  },
  memberAvatar: {
    width: 32,
    height: 32,
    borderRadius: 2,
    backgroundColor: "rgba(16,185,129,0.1)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  memberAvatarText: {
    fontSize: 13,
    color: "#10b981",
    fontWeight: "700",
  },
  memberInfo: {
    flex: 1,
    gap: 2,
  },
  memberName: {
    fontSize: 13,
    color: "#ffffff",
    fontWeight: "600",
  },
  memberEmail: {
    fontSize: 10,
    color: "#4a4a4a",
    fontWeight: "500",
  },
  memberRole: {
    backgroundColor: "rgba(16,185,129,0.06)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)",
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 2,
  },
  memberRoleText: {
    fontSize: 8,
    color: "#10b981",
    fontWeight: "700",
    letterSpacing: 0.5,
  },
});
