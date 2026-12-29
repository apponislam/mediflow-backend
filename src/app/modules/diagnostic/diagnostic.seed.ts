import prisma from "../../lib/prisma";
import { generateUniqueTestCode } from "./diagnostic.services";

const DEMO_TESTS = [
    {
        name: "Complete Blood Count (CBC)",
        category: "Hematology",
        sampleType: "Blood (EDTA)",
        description: "Measures red blood cells, white blood cells, hemoglobin, and platelets.",
        price: 500,
        turnaroundHours: 6,
        referenceRanges: { hemoglobin: "12.0-16.0 g/dL", wbc: "4000-11000 /uL", platelets: "150000-450000 /uL" },
    },
    {
        name: "Lipid Profile",
        category: "Biochemistry",
        sampleType: "Blood (Serum)",
        description: "Checks total cholesterol, HDL, LDL, and triglycerides.",
        price: 1200,
        turnaroundHours: 12,
        referenceRanges: { totalCholesterol: "<200 mg/dL", hdl: ">40 mg/dL", ldl: "<100 mg/dL", triglycerides: "<150 mg/dL" },
    },
    {
        name: "Fasting Blood Sugar (FBS)",
        category: "Biochemistry",
        sampleType: "Blood (Fluoride)",
        description: "Measures fasting glucose level for diabetes screening.",
        price: 250,
        turnaroundHours: 4,
        referenceRanges: { glucose: "70-99 mg/dL" },
    },
    {
        name: "HbA1c",
        category: "Biochemistry",
        sampleType: "Blood (EDTA)",
        description: "Average blood sugar control over the past 2 to 3 months.",
        price: 1000,
        turnaroundHours: 12,
        referenceRanges: { hba1c: "<5.7% normal" },
    },
    {
        name: "Liver Function Test (LFT)",
        category: "Biochemistry",
        sampleType: "Blood (Serum)",
        description: "Evaluates bilirubin, ALT, AST, and alkaline phosphatase levels.",
        price: 1100,
        turnaroundHours: 12,
        referenceRanges: { alt: "7-56 U/L", ast: "10-40 U/L", bilirubinTotal: "0.1-1.2 mg/dL" },
    },
    {
        name: "Serum Creatinine",
        category: "Biochemistry",
        sampleType: "Blood (Serum)",
        description: "Assesses kidney filtration function.",
        price: 350,
        turnaroundHours: 6,
        referenceRanges: { creatinine: "0.6-1.3 mg/dL" },
    },
    {
        name: "Thyroid Stimulating Hormone (TSH)",
        category: "Hormone",
        sampleType: "Blood (Serum)",
        description: "Screens thyroid gland activity.",
        price: 900,
        turnaroundHours: 24,
        referenceRanges: { tsh: "0.4-4.0 mIU/L" },
    },
    {
        name: "Urine Routine Examination (R/E)",
        category: "Pathology",
        sampleType: "Urine",
        description: "Physical, chemical, and microscopic urine analysis.",
        price: 300,
        turnaroundHours: 4,
        referenceRanges: { protein: "Negative", sugar: "Negative", pusCells: "0-5 /HPF" },
    },
    {
        name: "Chest X-Ray (PA View)",
        category: "Radiology",
        sampleType: "Imaging",
        description: "Standard chest radiograph for lungs and heart evaluation.",
        price: 700,
        turnaroundHours: 8,
    },
    {
        name: "ECG (12-Lead)",
        category: "Cardiology",
        sampleType: "Signal",
        description: "Records heart electrical activity and rhythm.",
        price: 600,
        turnaroundHours: 2,
    },
];

export const seedDiagnosticTests = async () => {
    try {
        let createdCount = 0;

        for (const item of DEMO_TESTS) {
            const existing = await prisma.diagnosticTest.findFirst({
                where: { name: item.name },
                select: { id: true },
            });

            if (!existing) {
                const code = await generateUniqueTestCode(item.name);
                await prisma.diagnosticTest.create({
                    data: {
                        ...item,
                        code,
                        isActive: true,
                    },
                });
                createdCount++;
            }
        }

        if (createdCount > 0) {
            console.log(`Seeded ${createdCount} demo diagnostic test(s).`);
        } else {
            console.log("Demo diagnostic tests already exist, skipping creation.");
        }
    } catch (error) {
        console.error("Error seeding diagnostic tests:", error);
    }
};
