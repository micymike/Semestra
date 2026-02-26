// Course Mapping Service
// Handles mapping between course codes and UUIDs

import { supabase } from './supabase-client';

export interface CourseMapping {
  code: string;
  uuid: string;
  name: string;
}

export class CourseMappingService {
  private static mappingCache: Map<string, string> = new Map();
  private static cacheExpiry: number = 0;
  private static CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  /**
   * Get UUID for a course code
   */
  static async getCourseUUID(courseCode: string): Promise<string | null> {
    // Check cache first
    if (this.mappingCache.has(courseCode) && Date.now() < this.cacheExpiry) {
      return this.mappingCache.get(courseCode)!;
    }

    try {
      const { data, error } = await supabase
        .from('courses')
        .select('id')
        .eq('code', courseCode)
        .single();

      if (error || !data) {
        console.log(`Course code ${courseCode} not found in database`);
        return null;
      }

      // Cache the result
      this.mappingCache.set(courseCode, data.id);
      this.cacheExpiry = Date.now() + this.CACHE_DURATION;

      return data.id;
    } catch (error) {
      console.error('Error getting course UUID:', error);
      return null;
    }
  }

  /**
   * Get course info by code or UUID
   */
  static async getCourse(identifier: string): Promise<CourseMapping | null> {
    try {
      // Try by UUID first
      const { data: uuidData, error: uuidError } = await supabase
        .from('courses')
        .select('id, code, name')
        .eq('id', identifier)
        .single();

      if (!uuidError && uuidData) {
        return {
          code: uuidData.code,
          uuid: uuidData.id,
          name: uuidData.name
        };
      }

      // Try by code
      const { data: codeData, error: codeError } = await supabase
        .from('courses')
        .select('id, code, name')
        .eq('code', identifier)
        .single();

      if (!codeError && codeData) {
        return {
          code: codeData.code,
          uuid: codeData.id,
          name: codeData.name
        };
      }

      return null;
    } catch (error) {
      console.error('Error getting course info:', error);
      return null;
    }
  }

  /**
   * Check if identifier is a UUID
   */
  static isUUID(identifier: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(identifier);
  }

  /**
   * Convert course code to UUID if needed
   */
  static async convertToUUID(identifier: string): Promise<string> {
    // If it's already a UUID, return as-is
    if (this.isUUID(identifier)) {
      return identifier;
    }

    // Try to get UUID for course code
    const uuid = await this.getCourseUUID(identifier);
    if (uuid) {
      return uuid;
    }

    // Fallback to original identifier
    console.warn(`Could not convert course code ${identifier} to UUID, using original`);
    return identifier;
  }

  /**
   * Clear cache
   */
  static clearCache(): void {
    this.mappingCache.clear();
    this.cacheExpiry = 0;
  }

  /**
   * Get all available courses
   */
  static async getAllCourses(): Promise<CourseMapping[]> {
    try {
      const { data, error } = await supabase
        .from('courses')
        .select('id, code, name')
        .order('name');

      if (error) {
        console.error('Error getting all courses:', error);
        return [];
      }

      return data?.map((course: any) => ({
        code: course.code,
        uuid: course.id,
        name: course.name
      })) || [];
    } catch (error) {
      console.error('Error getting all courses:', error);
      return [];
    }
  }
}

export default CourseMappingService;
