// Test file for PDF extraction and embedding processing
// This simulates the data that would be sent to process-embeddings

// Test 1: Create a simple test file
const testFileContent = `
THE FORMAL COMPENSATION MODEL

1. INTRODUCTION
The Formal Compensation Model (FCM) is a structured framework used to determine appropriate compensation levels for employees based on various factors.

2. COMPONENTS OF FCM
- Base Salary: The foundational component of compensation
- Variable Pay: Performance-based additions
- Benefits: Non-monetary compensation
- Perquisites: Additional privileges

3. DETERMINATION FACTORS
- Job evaluation scores
- Market competitiveness
- Individual performance
- Organizational financial capacity
- Legal and regulatory requirements

4. IMPLEMENTATION
Organizations should:
- Conduct regular market surveys
- Maintain internal equity
- Ensure transparent communication
- Review annually

5. CONCLUSION
The FCM provides a systematic approach to compensation that benefits both employers and employees.
`;

// Test 2: Simulate the request that would be sent
const testRequest = {
  fileId: "test_file_001",
  text: testFileContent,
  unitId: "test_unit_001",
  fileName: "test_compensation_model.txt",
  fileUrl: "https://example.com/test.pdf"
};

console.log("Test file content created");
console.log("Text length:", testFileContent.length);
console.log("Request:", JSON.stringify(testRequest, null, 2));