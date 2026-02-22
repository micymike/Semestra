// Example usage of Deadline Extraction Service
import { deadlineExtractionService } from './deadline-extraction';

// Example: Process a single announcement
async function processSingleAnnouncement() {
  const announcementText = "Midterm examination will be held on November 15th at 2 PM in the main lecture hall. Please review chapters 1-5 and bring your student ID.";
  const unitId = 'math-101';
  const announcementId = 'announcement-123';

  try {
    const deadlines = await deadlineExtractionService.extractDeadlinesFromText(
      announcementText,
      unitId,
      announcementId
    );

    console.log(`Extracted ${deadlines.length} deadlines:`, deadlines);

    // Process each extracted deadline
    for (const deadline of deadlines) {
      console.log(`Deadline: ${deadline.title}`);
      console.log(`Due: ${deadline.dueDate.toDateString()} at ${deadline.dueTime || 'any time'}`);
      console.log(`Priority: ${deadline.priority}`);
      console.log(`Confidence: ${deadline.confidence}`);
    }

  } catch (error) {
    console.error('Failed to process announcement:', error);
  }
}

// Example: Get upcoming deadlines for a unit
async function getUpcomingDeadlines() {
  const unitId = 'math-101';
  
  try {
    const upcomingDeadlines = await deadlineExtractionService.getUpcomingDeadlines(unitId, 30);
    
    console.log(`Found ${upcomingDeadlines.length} upcoming deadlines for unit ${unitId}:`);
    
    for (const deadline of upcomingDeadlines) {
      const daysUntil = Math.ceil((deadline.dueDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
      console.log(`- ${deadline.title} (${daysUntil} days)`);
    }

  } catch (error) {
    console.error('Failed to get upcoming deadlines:', error);
  }
}

// Example: Batch process multiple announcements
async function batchProcessAnnouncements() {
  const announcements = [
    { id: 'ann1', text: "Final exam on December 10th at 9 AM", unitId: 'cs-101' },
    { id: 'ann2', text: "Project presentation due December 5th", unitId: 'cs-101' },
    { id: 'ann3', text: "Lab report submission by November 20th", unitId: 'cs-101' }
  ];

  try {
    const results = await Promise.allSettled(
      announcements.map(ann => deadlineExtractionService.processAnnouncement(ann.id, ann.unitId))
    );

    const successful = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;

    console.log(`Batch processing complete: ${successful} successful, ${failed} failed`);

  } catch (error) {
    console.error('Batch processing failed:', error);
  }
}

// Export for use in other modules
export { processSingleAnnouncement, getUpcomingDeadlines, batchProcessAnnouncements };
