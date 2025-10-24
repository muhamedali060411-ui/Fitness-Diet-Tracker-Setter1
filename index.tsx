import React, { useState, useEffect, FormEvent, useId, useMemo, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import { GoogleGenAI, Type } from "@google/genai";
import {
  ArrowRight,
  Sparkles,
  Utensils,
  Dumbbell,
  ChevronDown,
  Flame,
  Fish,
  RotateCcw,
  AlertTriangle,
  Zap,
  History,
  Trash2,
  Calendar,
  Weight,
  Target,
  LineChart,
  PlusCircle,
  Clock,
  StickyNote,
  Award,
  User,
  X,
  Droplet,
  CheckCircle,
  Info,
  ThumbsUp,
  ThumbsDown,
  Search,
  HeartPulse,
  Smartphone,
  UploadCloud
} from 'lucide-react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  // FIX: Aliased Tooltip to avoid naming conflict with custom Tooltip component
  Tooltip as ChartTooltip,
  Legend,
  Filler
} from 'chart.js';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  // FIX: Use aliased ChartTooltip for registration
  ChartTooltip,
  Legend,
  Filler
);

// --- TYPES ---
enum Gender {
  MALE = 'Male',
  FEMALE = 'Female',
  OTHER = 'Other'
}

enum CharacterGender {
    MALE = 'Male',
    FEMALE = 'Female',
}

enum ActivityLevel {
  SEDENTARY = 'Sedentary (little or no exercise)',
  LIGHTLY_ACTIVE = 'Lightly active (light exercise/sports 1-3 days/week)',
  MODERATELY_ACTIVE = 'Moderately active (moderate exercise/sports 3-5 days/week)',
  VERY_ACTIVE = 'Very active (hard exercise/sports 6-7 days a week)',
  SUPER_ACTIVE = 'Super active (very hard exercise/physical job & exercise two times a day)'
}

enum FitnessGoal {
  LOSE_WEIGHT = 'Lose Weight',
  GAIN_MUSCLE = 'Gain Muscle',
  MAINTAIN_WEIGHT = 'Maintain Weight'
}

enum Language {
  ENGLISH = 'English',
  GERMAN = 'German',
  SPANISH = 'Spanish',
  FRENCH = 'French',
  ITALIAN = 'Italian',
  PORTUGUESE = 'Portuguese',
  DUTCH = 'Dutch',
  RUSSIAN = 'Russian',
  CHINESE_SIMPLIFIED = 'Chinese (Simplified)',
  JAPANESE = 'Japanese'
}

enum Intensity {
    LOW = 'Low',
    MEDIUM = 'Medium',
    HIGH = 'High',
}

interface ActivityLog {
    id: string;
    date: string; // ISO 8601 format
    type: string;
    duration?: number; // in minutes
    intensity?: Intensity;
    notes?: string;
    amount?: number; // in ml for water
}

interface UserProfile {
  age: number;
  gender: Gender;
  weight: number;
  height: number;
  activityLevel: ActivityLevel;
  goal: string; // Can be FitnessGoal or custom string
}

interface UserData extends UserProfile {
  timeframe: number; // in weeks
  language: Language;
  waterIntake: number; // in liters
  preferredFoods?: string;
  dailyCalorieGoal: number; // in kcal
}

interface Exercise {
  name: string;
  instructions: string[];
  muscleGroups: string[];
  variations: string[];
}

interface WorkoutDay {
  [day: string]: Exercise[];
}

interface Meal {
  description: string;
  calories: number;
  protein: number;
}

interface DietDay {
  [day: string]: {
    Breakfast: Meal[];
    Lunch: Meal[];
    Dinner: Meal[];
    Snacks: Meal[];
  };
}

interface FitnessPlan {
  summary: string;
  workoutPlan: WorkoutDay;
  dietPlan: DietDay;
  recommendedWaterIntake: number; // in liters
}

interface CompletionStatus {
  [day: string]: {
    workouts: string[]; // array of exercise names
    meals: string[];    // array of meal descriptions
  };
}

interface SavedPlan {
  id: string;
  date: string; // ISO 8601 format
  userData: UserData;
  plan: FitnessPlan;
  completionStatus: CompletionStatus;
}

// --- CONSTANTS ---
const GENDER_OPTIONS = Object.values(Gender);
const ACTIVITY_LEVEL_OPTIONS = Object.values(ActivityLevel);
const FITNESS_GOAL_OPTIONS = Object.values(FitnessGoal);
const LANGUAGE_OPTIONS = Object.values(Language);
const DAYS_PER_LEVEL = 5;
const APP_NAME = "my Fitness and Diet Coach";

const FOOD_PREFERENCES: Record<string, string[]> = {
    "Lean Proteins": ["Chicken Breast", "Turkey", "Salmon", "Tuna", "Eggs", "Tofu", "Lentils"],
    "Complex Carbs": ["Oatmeal", "Brown Rice", "Quinoa", "Sweet Potatoes", "Whole Wheat Bread"],
    "Vegetables": ["Broccoli", "Spinach", "Bell Peppers", "Kale", "Tomatoes", "Cucumber"],
    "Fruits": ["Apple", "Banana", "Berries", "Orange", "Avocado"],
    "Healthy Fats": ["Almonds", "Walnuts", "Chia Seeds", "Olive Oil"]
};

// --- HELPERS ---
const calculateLevel = (activityLog: ActivityLog[]) => {
    const uniqueWorkoutDays = new Set(activityLog.filter(log => log.type !== 'Water Intake').map(log => new Date(log.date).toDateString())).size;
    const level = Math.floor(uniqueWorkoutDays / DAYS_PER_LEVEL) + 1;
    const progress = uniqueWorkoutDays % DAYS_PER_LEVEL;
    return {
        level,
        progress,
        activeDays: uniqueWorkoutDays,
        xpForNextLevel: DAYS_PER_LEVEL
    };
};

const formatDate = (isoString: string): string => {
    return new Date(isoString).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
};

const calculateCalorieGoal = (data: UserProfile): number => {
    const { age, gender, weight, height, activityLevel, goal } = data;

    // Return 0 if data is incomplete
    if(!age || !weight || !height) return 0;

    let bmr: number;
    // Harris-Benedict Equation for BMR
    if (gender === Gender.MALE) {
        bmr = 88.362 + (13.397 * weight) + (4.799 * height) - (5.677 * age);
    } else if (gender === Gender.FEMALE) {
        bmr = 447.593 + (9.247 * weight) + (3.098 * height) - (4.330 * age);
    } else { // Gender.OTHER, use an average of male and female formulas
        const bmrMale = 88.362 + (13.397 * weight) + (4.799 * height) - (5.677 * age);
        const bmrFemale = 447.593 + (9.247 * weight) + (3.098 * height) - (4.330 * age);
        bmr = (bmrMale + bmrFemale) / 2;
    }

    const activityMultipliers: { [key in ActivityLevel]: number } = {
        [ActivityLevel.SEDENTARY]: 1.2,
        [ActivityLevel.LIGHTLY_ACTIVE]: 1.375,
        [ActivityLevel.MODERATELY_ACTIVE]: 1.55,
        [ActivityLevel.VERY_ACTIVE]: 1.725,
        [ActivityLevel.SUPER_ACTIVE]: 1.9,
    };

    const tdee = bmr * activityMultipliers[activityLevel]; // Total Daily Energy Expenditure

    let finalCalories: number;
    switch(goal) {
        case FitnessGoal.LOSE_WEIGHT:
            finalCalories = tdee - 500;
            break;
        case FitnessGoal.GAIN_MUSCLE:
            finalCalories = tdee + 400; // A moderate surplus for lean gains
            break;
        case FitnessGoal.MAINTAIN_WEIGHT:
        default:
            finalCalories = tdee;
            break;
    }

    // Return a rounded, sensible number
    return Math.round(finalCalories / 10) * 10;
};


// --- GEMINI SERVICE ---
const generateFitnessPlan = async (userData: UserData, dislikedMeals: string[]): Promise<FitnessPlan> => {
    const API_KEY = process.env.API_KEY;
    if (!API_KEY) {
      throw new Error("API_KEY environment variable is not set");
    }
    const ai = new GoogleGenAI({ apiKey: API_KEY });

    const mealItemSchema = {
        type: Type.OBJECT,
        properties: {
            description: { type: Type.STRING, description: "Description of the food item." },
            calories: { type: Type.NUMBER, description: "Estimated calories per portion." },
            protein: { type: Type.NUMBER, description: "Estimated protein in grams per portion." }
        },
        required: ['description', 'calories', 'protein']
    };

    const dailyDietSchema = {
        type: Type.OBJECT,
        properties: {
            Breakfast: { type: Type.ARRAY, items: mealItemSchema },
            Lunch: { type: Type.ARRAY, items: mealItemSchema },
            Dinner: { type: Type.ARRAY, items: mealItemSchema },
            Snacks: { type: Type.ARRAY, items: mealItemSchema }
        }
    };

    const exerciseSchema = {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "The full name of the exercise, including reps and sets (e.g., 'Push-ups (3 sets of 12 reps)')." },
        instructions: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Step-by-step instructions on how to perform the exercise correctly." },
        muscleGroups: { type: Type.ARRAY, items: { type: Type.STRING }, description: "A list of the primary muscle groups targeted by this exercise (e.g., ['Chest', 'Shoulders', 'Triceps'])." },
        variations: { type: Type.ARRAY, items: { type: Type.STRING }, description: "A list of 2-3 alternative exercises or variations that target similar muscle groups." }
      },
      required: ['name', 'instructions', 'muscleGroups', 'variations']
    };

    const responseSchema = {
        type: Type.OBJECT,
        properties: {
            summary: {
                type: Type.STRING,
                description: "A brief, motivational summary of the plan, max 2 sentences."
            },
            workoutPlan: {
                type: Type.OBJECT,
                description: "A 7-day workout plan. Keys should be days of the week (e.g., 'Monday'). Each day is an array of exercise objects.",
                properties: {
                    Monday: { type: Type.ARRAY, items: exerciseSchema },
                    Tuesday: { type: Type.ARRAY, items: exerciseSchema },
                    Wednesday: { type: Type.ARRAY, items: exerciseSchema },
                    Thursday: { type: Type.ARRAY, items: exerciseSchema },
                    Friday: { type: Type.ARRAY, items: exerciseSchema },
                    Saturday: { type: Type.ARRAY, items: exerciseSchema },
                    Sunday: { type: Type.ARRAY, items: exerciseSchema }
                },
            },
            dietPlan: {
                type: Type.OBJECT,
                description: "A 7-day diet plan with nutritional info. Keys should be days of the week.",
                properties: {
                    Monday: dailyDietSchema,
                    Tuesday: dailyDietSchema,
                    Wednesday: dailyDietSchema,
                    Thursday: dailyDietSchema,
                    Friday: dailyDietSchema,
                    Saturday: dailyDietSchema,
                    Sunday: dailyDietSchema,
                }
            },
            recommendedWaterIntake: {
                type: Type.NUMBER,
                description: "Recommended daily water intake goal in liters (e.g., 3.5)."
            }
        }
    };

    const generatePrompt = (userData: UserData, dislikedMeals: string[]): string => {
      const dislikedMealsPrompt = dislikedMeals.length > 0 
        ? `- Disliked Foods (CRITICAL: DO NOT include these in the plan): ${dislikedMeals.join(', ')}` 
        : '';

      const customGoalPrompt = !Object.values(FitnessGoal).includes(userData.goal as FitnessGoal)
        ? `The user has a custom goal: "${userData.goal}". Tailor the workout plan's focus and intensity specifically to help achieve this.`
        : '';

      return `
        You are an expert fitness coach and nutritionist. Your task is to generate a personalized 7-day workout and diet plan.

        **IMPORTANT**: The plan's content (summaries, exercise names, meal descriptions, etc.) must be written in ${userData.language}. The JSON structure, including all keys (like "summary", "workoutPlan", "calories", "protein"), MUST remain in English as defined in the schema.

        User Data:
        - Age: ${userData.age}
        - Gender: ${userData.gender}
        - Weight: ${userData.weight} kg
        - Height: ${userData.height} cm
        - Activity Level: ${userData.activityLevel}
        - Fitness Goal: ${userData.goal}
        - Timeframe: ${userData.timeframe} weeks
        - Current Daily Water Intake: ${userData.waterIntake} liters
        - Daily Calorie Goal: ${userData.dailyCalorieGoal} kcal
        - Preferred Foods: ${userData.preferredFoods || 'None specified'}
        ${dislikedMealsPrompt}
        - Desired Language for Plan: ${userData.language}

        Instructions:
        1.  Generate all textual content for the plan in ${userData.language}.
        2.  Create a balanced workout plan. For a 'Gain Muscle' goal, focus on strength training. For 'Lose Weight', combine cardio and resistance training. For 'Maintain Weight', suggest a mix of activities. Include at least one rest day. For each exercise, provide the name (including sets/reps), detailed instructions, a list of primary muscle groups targeted, and a list of 2-3 alternative exercise variations.
        3.  ${customGoalPrompt}
        4.  Create a healthy diet plan with suggestions for Breakfast, Lunch, Dinner, and Snacks for each of the 7 days. The total daily calories for the diet plan should be as close as possible to the user's 'Daily Calorie Goal' of ${userData.dailyCalorieGoal} kcal.
        5.  Incorporate the user's "Preferred Foods" into some meals, but ensure the overall diet is varied and balanced.
        6.  CRITICAL: You MUST NOT include any of the "Disliked Foods" in the plan.
        7.  For EACH meal item (in Breakfast, Lunch, Dinner, and Snacks), you MUST provide an estimated 'calories' (number) and 'protein' in grams (number).
        8.  Based on the user's data, calculate a 'recommendedWaterIntake' in liters and include it in the response.
        9.  The output MUST be a valid JSON object matching the provided schema. Do not include any markdown formatting like \`\`\`json.
        `;
    };
    
    const prompt = generatePrompt(userData, dislikedMeals);

    try {
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: responseSchema,
                temperature: 0.7,
            },
        });
        
        let jsonText = response.text.trim();
        const jsonStartIndex = jsonText.indexOf('{');
        const jsonEndIndex = jsonText.lastIndexOf('}');
        if (jsonStartIndex !== -1 && jsonEndIndex !== -1 && jsonEndIndex > jsonStartIndex) {
            jsonText = jsonText.substring(jsonStartIndex, jsonEndIndex + 1);
        } else {
            if (jsonText.startsWith('```json')) {
                jsonText = jsonText.substring('```json'.length);
            }
            if (jsonText.endsWith('```')) {
                jsonText = jsonText.slice(0, -'```'.length);
            }
        }
        
        const plan = JSON.parse(jsonText);
        return plan;

    } catch (error) {
        console.error("Error generating fitness plan:", error);
        throw new Error("Failed to generate a fitness plan. The model may be unavailable or the request was invalid. Please try again.");
    }
};

// --- COMPONENTS ---

const LoadingSpinner: React.FC = () => {
  const motivationalMessages = [
    "Crafting your personalized plan...",
    "Analyzing your fitness goals...",
    "Building your path to success...",
    "Consulting with our AI experts...",
    "Tailoring your workouts and meals...",
    "Just a moment, greatness awaits!",
  ];
  const [message, setMessage] = useState(motivationalMessages[0]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setMessage(prevMessage => {
        const currentIndex = motivationalMessages.indexOf(prevMessage);
        const nextIndex = (currentIndex + 1) % motivationalMessages.length;
        return motivationalMessages[nextIndex];
      });
    }, 2000);

    return () => clearInterval(intervalId);
  }, []);

  return (
    <div className="flex flex-col items-center justify-center gap-6 text-slate-300 h-96 animate-fade-in">
      <svg className="w-16 h-16 animate-spin-slow" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="45" stroke="#334155" strokeWidth="5" fill="none" />
        <path d="M50 5 A 45 45 0 0 1 95 50" stroke="#AFFF00" strokeWidth="5" fill="none" strokeLinecap="round" />
      </svg>
      <p className="text-lg font-semibold text-center transition-opacity duration-500">{message}</p>
    </div>
  );
};

const ErrorMessage: React.FC<{ message: string; onRetry: () => void; }> = ({ message, onRetry }) => {
  return (
    <div className="flex flex-col items-center justify-center gap-4 text-red-400 p-8 bg-red-900/10 border-2 border-red-500/20 rounded-2xl max-w-lg mx-auto animate-fade-in">
      <AlertTriangle className="w-12 h-12 text-red-500" />
      <p className="font-semibold text-xl text-red-300">An Error Occurred</p>
      <p className="text-center text-sm text-red-400">{message}</p>
      <button 
        type="button" 
        onClick={onRetry}
        className="mt-4 flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-4 rounded-lg transition-colors"
      >
        <RotateCcw className="w-4 h-4" />
        Try Again
      </button>
    </div>
  );
};

const MealSection: React.FC<{
  title: string,
  items: Meal[],
  day: string,
  completedMeals: string[],
  onToggleComplete: (day: string, mealDescription: string, isComplete: boolean) => void,
  onRateMeal: (mealDescription: string, rating: 'good' | 'bad') => void,
  dislikedMeals: string[],
}> = ({ title, items, day, completedMeals, onToggleComplete, onRateMeal, dislikedMeals }) => {
    if (!items || items.length === 0) return null;
    return (
        <div>
            <h5 className="font-semibold text-slate-200 mb-2">{title}</h5>
            <ul className="space-y-3">
                {items.map((item, i) => {
                    const isCompleted = completedMeals.includes(item.description);
                    const isDisliked = dislikedMeals.includes(item.description);
                    return (
                      <li key={i} className="flex items-start gap-3 text-sm p-2 bg-slate-800/50 rounded-md">
                          <input
                            type="checkbox"
                            checked={isCompleted}
                            onChange={(e) => onToggleComplete(day, item.description, e.target.checked)}
                            className="mt-1 flex-shrink-0 w-4 h-4 bg-slate-700 border-slate-600 rounded text-[#AFFF00] focus:ring-[#AFFF00]/50"
                          />
                          <div className="flex-1">
                            <span className={`text-slate-300 ${isCompleted ? 'line-through text-slate-500' : ''}`}>{item.description}</span>
                            <div className="flex items-center gap-3 text-xs text-slate-400 mt-1">
                                <span className="flex items-center gap-1"><Flame className="w-3 h-3 text-orange-400"/> {item.calories} kcal</span>
                                <span className="flex items-center gap-1"><Fish className="w-3 h-3 text-cyan-400"/> {item.protein}g protein</span>
                            </div>
                          </div>
                          <div className="flex gap-2 items-center">
                              <button onClick={() => onRateMeal(item.description, 'good')} title="Like meal">
                                  <ThumbsUp className={`w-4 h-4 transition-colors ${!isDisliked ? 'text-green-400' : 'text-slate-500 hover:text-green-400'}`} />
                              </button>
                              <button onClick={() => onRateMeal(item.description, 'bad')} title="Dislike meal">
                                  <ThumbsDown className={`w-4 h-4 transition-colors ${isDisliked ? 'text-red-400' : 'text-slate-500 hover:text-red-400'}`} />
                              </button>
                          </div>
                      </li>
                    );
                })}
            </ul>
        </div>
    )
};

const DayCard: React.FC<{
    day: string,
    plan: FitnessPlan,
    isExpanded: boolean,
    onToggle: (day: string) => void,
    completionStatus: CompletionStatus,
    onToggleItemCompletion: (day: string, itemType: 'workout' | 'meal', itemName: string, isComplete: boolean) => void,
    onRateMeal: (mealDescription: string, rating: 'good' | 'bad') => void,
    dislikedMeals: string[],
    onExerciseClick: (exercise: Exercise) => void,
}> = ({ day, plan, isExpanded, onToggle, completionStatus, onToggleItemCompletion, onRateMeal, dislikedMeals, onExerciseClick }) => {
    const workout = plan.workoutPlan[day];
    const diet = plan.dietPlan[day];
    const isRestDay = !workout || workout.length === 0;
    const completedWorkouts = completionStatus[day]?.workouts || [];
    const completedMeals = completionStatus[day]?.meals || [];

    return (
        <div className="bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl overflow-hidden transition-all duration-300">
            <button
                onClick={() => onToggle(day)}
                className="w-full flex justify-between items-center p-4 sm:p-6 text-left"
            >
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <h3 className="text-xl font-bold text-slate-100">{day}</h3>
                    <span className={`text-sm font-medium px-3 py-1 rounded-full ${isRestDay ? 'bg-sky-500/20 text-sky-300' : 'bg-[#AFFF00]/20 text-[#AFFF00]'}`}>
                        {isRestDay ? 'Rest Day' : workout[0].name.split('(')[0].trim()}
                    </span>
                </div>
                <ChevronDown className={`w-6 h-6 text-slate-400 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} />
            </button>
            {isExpanded && (
                <div className="px-4 sm:px-6 pb-6 animate-fade-in-down">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-slate-800">
                        <div className="space-y-3">
                             <h4 className="flex items-center gap-2 font-semibold text-lg text-[#AFFF00]"><Dumbbell /> Workout</h4>
                             <ul className="space-y-2 text-slate-300">
                               {isRestDay ? <li className="pl-6">Active Recovery or Full Rest</li> : workout.map((ex, i) => {
                                  const isCompleted = completedWorkouts.includes(ex.name);
                                  return (
                                    <li key={i} className="flex items-start gap-3">
                                        <input
                                          type="checkbox"
                                          checked={isCompleted}
                                          onChange={(e) => onToggleItemCompletion(day, 'workout', ex.name, e.target.checked)}
                                          className="mt-1 flex-shrink-0 w-4 h-4 bg-slate-700 border-slate-600 rounded text-[#AFFF00] focus:ring-[#AFFF00]/50"
                                        />
                                        <button onClick={() => onExerciseClick(ex)} className={`text-left transition-colors ${isCompleted ? 'line-through text-slate-500' : 'hover:text-[#AFFF00]'}`}>{ex.name}</button>
                                    </li>
                                  );
                               })}
                            </ul>
                        </div>
                        <div className="space-y-4">
                            <h4 className="flex items-center gap-2 font-semibold text-lg text-[#AFFF00]"><Utensils /> Diet</h4>
                            {diet ? (
                                <div className="space-y-3 text-slate-300">
                                    <MealSection title="Breakfast" items={diet.Breakfast} day={day} completedMeals={completedMeals} onToggleComplete={(d, m, c) => onToggleItemCompletion(d, 'meal', m, c)} onRateMeal={onRateMeal} dislikedMeals={dislikedMeals} />
                                    <MealSection title="Lunch" items={diet.Lunch} day={day} completedMeals={completedMeals} onToggleComplete={(d, m, c) => onToggleItemCompletion(d, 'meal', m, c)} onRateMeal={onRateMeal} dislikedMeals={dislikedMeals} />
                                    <MealSection title="Dinner" items={diet.Dinner} day={day} completedMeals={completedMeals} onToggleComplete={(d, m, c) => onToggleItemCompletion(d, 'meal', m, c)} onRateMeal={onRateMeal} dislikedMeals={dislikedMeals} />
                                    <MealSection title="Snacks" items={diet.Snacks} day={day} completedMeals={completedMeals} onToggleComplete={(d, m, c) => onToggleItemCompletion(d, 'meal', m, c)} onRateMeal={onRateMeal} dislikedMeals={dislikedMeals} />
                                </div>
                            ) : <p className="text-slate-400">No diet plan specified.</p>}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

const PlanDisplay: React.FC<{
    plan: FitnessPlan;
    completionStatus: CompletionStatus;
    onToggleItemCompletion: (day: string, itemType: 'workout' | 'meal', itemName: string, isComplete: boolean) => void;
    onRateMeal: (mealDescription: string, rating: 'good' | 'bad') => void,
    dislikedMeals: string[],
    onExerciseClick: (exercise: Exercise) => void,
}> = ({ plan, completionStatus, onToggleItemCompletion, onRateMeal, dislikedMeals, onExerciseClick }) => {
  const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [mealSearchTerm, setMealSearchTerm] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<string>('All');

  const toggleDay = (day: string) => {
    setExpandedDay(expandedDay === day ? null : day);
  };
  
  const allMuscleGroups = useMemo(() => {
    const muscles = new Set<string>();
    DAYS_OF_WEEK.forEach(day => {
        (plan.workoutPlan[day] || []).forEach(ex => {
            ex.muscleGroups.forEach(m => muscles.add(m));
        });
    });
    return ['All', ...Array.from(muscles).sort()];
  }, [plan]);

  const filteredPlan = useMemo(() => {
    if (!mealSearchTerm && muscleFilter === 'All') return plan;

    const lowercasedSearch = mealSearchTerm.toLowerCase();
    const newPlan = JSON.parse(JSON.stringify(plan)) as FitnessPlan;

    for (const day of DAYS_OF_WEEK) {
        // Filter Meals
        if (newPlan.dietPlan[day]) {
            (Object.keys(newPlan.dietPlan[day]) as Array<keyof typeof newPlan.dietPlan[string]>).forEach(mealType => {
                newPlan.dietPlan[day][mealType] = newPlan.dietPlan[day][mealType].filter(meal => 
                    meal.description.toLowerCase().includes(lowercasedSearch)
                );
            });
        }
        // Filter Workouts
        if (newPlan.workoutPlan[day] && muscleFilter !== 'All') {
            newPlan.workoutPlan[day] = newPlan.workoutPlan[day].filter(ex => 
                ex.muscleGroups.includes(muscleFilter)
            );
        }
    }
    return newPlan;
  }, [plan, mealSearchTerm, muscleFilter]);
  
  const noResults = useMemo(() => {
    return DAYS_OF_WEEK.every(day => {
      const diet = filteredPlan.dietPlan[day];
      const workout = filteredPlan.workoutPlan[day];
      const hasMeals = diet && (diet.Breakfast.length > 0 || diet.Lunch.length > 0 || diet.Dinner.length > 0 || diet.Snacks.length > 0);
      const hasWorkouts = workout && workout.length > 0;
      return !hasMeals && !hasWorkouts;
    });
  }, [filteredPlan]);

  return (
    <div className="w-full animate-fade-in space-y-8">
      <div className="text-center p-6 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl shadow-lg">
        <h2 className="text-2xl font-bold text-[#AFFF00] mb-2">Your Personalized Plan</h2>
        <p className="text-slate-300 italic max-w-2xl mx-auto">{plan.summary}</p>
        <p className="text-slate-300 mt-2 flex items-center justify-center gap-2">
            <Droplet className="w-4 h-4 text-sky-400" /> Daily Water Goal: <span className="font-bold text-white">{plan.recommendedWaterIntake} Liters</span>
        </p>
      </div>

      <div className="p-4 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl space-y-4">
          <div className="relative">
              <input 
                  type="text"
                  placeholder="Search meals..."
                  value={mealSearchTerm}
                  onChange={(e) => setMealSearchTerm(e.target.value)}
                  className="w-full bg-[#121212] border-2 border-slate-700 rounded-lg py-2 pl-10 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-[#AFFF00] focus:border-[#AFFF00] transition-colors"
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
          </div>
          <div>
              <p className="text-sm font-medium text-slate-400 mb-2">Filter workout by muscle group:</p>
              <div className="flex flex-wrap gap-2">
                  {allMuscleGroups.map(muscle => (
                      <button 
                          key={muscle}
                          onClick={() => setMuscleFilter(muscle)}
                          className={`px-3 py-1 text-xs font-semibold rounded-full transition-colors ${muscleFilter === muscle ? 'bg-[#AFFF00] text-black' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'}`}
                      >
                          {muscle}
                      </button>
                  ))}
              </div>
          </div>
      </div>
      
      {noResults ? (
        <div className="text-center p-10 text-slate-400">No results found for your filters.</div>
      ) : (
        <div className="space-y-4">
          {DAYS_OF_WEEK.map(day => {
            const diet = filteredPlan.dietPlan[day];
            const workout = filteredPlan.workoutPlan[day];
            const hasMeals = diet && (diet.Breakfast.length > 0 || diet.Lunch.length > 0 || diet.Dinner.length > 0 || diet.Snacks.length > 0);
            const hasWorkouts = workout && workout.length > 0;
            
            if (!hasMeals && !hasWorkouts) {
                return null;
            }

            return (
              <DayCard 
                key={day}
                day={day}
                plan={filteredPlan}
                // FIX: Ensure mealSearchTerm is evaluated as a boolean for the isExpanded prop.
                isExpanded={expandedDay === day || !!mealSearchTerm || muscleFilter !== 'All'}
                onToggle={toggleDay}
                completionStatus={completionStatus}
                onToggleItemCompletion={onToggleItemCompletion}
                onRateMeal={onRateMeal}
                dislikedMeals={dislikedMeals}
                onExerciseClick={onExerciseClick}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

const Tooltip: React.FC<{text: string}> = ({ text }) => (
    <div className="relative group flex items-center">
        <Info className="w-4 h-4 text-slate-500 cursor-pointer" />
        <div className="absolute bottom-full mb-2 w-64 bg-slate-800 text-white text-xs rounded-lg p-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-10 shadow-lg border border-slate-700">
            {text}
        </div>
    </div>
);

const InputField: React.FC<{
    name: string;
    label: string;
    value: string;
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    error?: string;
    isMultiNumber?: boolean;
    unit?: string;
    placeholder?: string;
    tooltipText?: string;
}> = ({ name, label, value, onChange, error, isMultiNumber = false, unit, placeholder, tooltipText }) => {
    const id = useId();
    return (
        <div className="relative flex flex-col">
            <div className="flex items-center gap-2 mb-2">
                <label htmlFor={id} className="text-sm font-medium text-slate-400">{label}</label>
                {tooltipText && <Tooltip text={tooltipText} />}
            </div>
            <input
                type="text"
                id={id}
                name={name}
                value={value}
                onChange={onChange}
                className={`bg-[#1e1e1e] border-2 ${error ? 'border-red-500' : 'border-slate-700'} rounded-lg py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#AFFF00] focus:border-[#AFFF00] transition-colors w-full`}
                placeholder={placeholder || (isMultiNumber ? 'e.g., 70 or 70.5' : '')}
            />
            {unit && <span className="absolute top-10 right-0 pr-3 flex items-center text-sm text-slate-500">{unit}</span>}
            {isMultiNumber && !error && <p className="text-slate-500 text-xs mt-2">Enter single or comma-separated values (average is used).</p>}
            {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
        </div>
    );
};

const SelectField: React.FC<{
    name: string;
    label: string;
    value: string;
    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
    options: (string | { value: string; label: string })[];
    tooltipText?: string;
}> = ({ name, label, value, onChange, options, tooltipText }) => {
    const id = useId();
    return(
        <div className="flex flex-col">
            <div className="flex items-center gap-2 mb-2">
              <label htmlFor={id} className="text-sm font-medium text-slate-400">{label}</label>
              {tooltipText && <Tooltip text={tooltipText} />}
            </div>
            <select
            id={id}
            name={name}
            value={value}
            onChange={onChange}
            className="w-full bg-[#1e1e1e] border-2 border-slate-700 rounded-lg py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#AFFF00] focus:border-[#AFFF00] transition-colors appearance-none"
            >
            {options.map(opt => {
                if (typeof opt === 'string') {
                    return <option key={opt} value={opt}>{opt}</option>;
                }
                return <option key={opt.value} value={opt.value}>{opt.label}</option>;
            })}
            </select>
        </div>
    );
};

const UserInputForm: React.FC<{
  onSubmit: (data: UserData) => void;
  isLoading: boolean;
  initialData?: Partial<UserData>;
  profileData: UserProfile | null;
}> = ({ onSubmit, isLoading, initialData, profileData }) => {
  // FIX: Removed default `initialData = {}` which caused type errors.
  // Properties are now safely accessed with optional chaining below.
  const [formData, setFormData] = useState({
    timeframe: initialData?.timeframe?.toString() || '12',
    language: initialData?.language || Language.ENGLISH,
    waterIntake: initialData?.waterIntake?.toString() || '3',
    customPreferredFoods: '',
    selectedPreferredFoods: [] as string[],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  const fullProfile = useMemo(() => {
      if (!profileData) return null;
      return { ...profileData, ...formData };
  }, [profileData, formData]);
  
  const estimatedCalories = useMemo(() => {
      if (!profileData) return 0;
      return calculateCalorieGoal(profileData);
  }, [profileData]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    const isNumericField = ['timeframe', 'waterIntake'].includes(name);

    if (isNumericField) {
        if (/^[\d, .]*$/.test(value)) {
            setFormData(prev => ({ ...prev, [name]: value }));
        }
    } else {
        setFormData(prev => ({ ...prev, [name]: value }));
    }
  };
  
  const handleFoodCheckboxChange = (food: string) => {
      setFormData(prev => {
          const newSelection = prev.selectedPreferredFoods.includes(food)
            ? prev.selectedPreferredFoods.filter(f => f !== food)
            : [...prev.selectedPreferredFoods, food];
          return { ...prev, selectedPreferredFoods: newSelection };
      });
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};
    const validateNumericField = (value: string, fieldName: string): string | null => {
        if (!value.trim()) return `${fieldName} is required.`;
        const numbers = value.split(',').map(s => s.trim()).filter(Boolean).map(Number);
        if (numbers.length === 0 || numbers.some(isNaN)) return `Invalid number format. Use numbers, commas, or decimals.`;
        if (numbers.some(n => n <= 0)) return `Must be a positive number.`;
        return null;
    }

    ['timeframe', 'waterIntake'].forEach(field => {
        // FIX: Use a more specific type assertion for `field` to ensure `formData[field]` is correctly typed as `string`.
        const error = validateNumericField(formData[field as 'timeframe' | 'waterIntake'], field.charAt(0).toUpperCase() + field.slice(1));
        if (error) newErrors[field] = error;
    });
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (validateForm() && profileData) {
        const processNumericInput = (value: string): number => {
            const numbers = value.split(',').map(s => s.trim()).filter(Boolean).map(Number);
            const sum = numbers.reduce((a, b) => a + b, 0);
            return parseFloat((sum / numbers.length).toFixed(2));
        };
        
        const combinedPreferredFoods = [
            ...formData.selectedPreferredFoods,
            ...formData.customPreferredFoods.split(',').map(s => s.trim()).filter(Boolean)
        ].join(', ');

        onSubmit({
          ...profileData,
          timeframe: Math.round(processNumericInput(formData.timeframe)),
          language: formData.language as Language,
          waterIntake: processNumericInput(formData.waterIntake),
          preferredFoods: combinedPreferredFoods,
          dailyCalorieGoal: estimatedCalories,
        });
    }
  };

  if (!profileData) {
    return (
        <div className="text-center p-10 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl animate-fade-in">
            <User className="w-16 h-16 mx-auto text-[#AFFF00] mb-4" />
            <h2 className="text-2xl font-bold text-slate-200 mb-2">Create Your Profile</h2>
            <p className="text-slate-400">Please go to the "Profile" tab to enter your details before generating a plan.</p>
        </div>
    );
  }

  return (
    <div className="bg-[#1e1e1e]/50 border border-slate-800 p-6 sm:p-8 rounded-2xl shadow-2xl max-w-2xl mx-auto animate-fade-in">
        <form onSubmit={handleSubmit} className="space-y-8">
            <fieldset>
                <legend className="text-xl font-semibold text-[#AFFF00] mb-4 w-full">1. Your Profile Summary</legend>
                 <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center p-4 bg-slate-800/50 rounded-lg">
                    <div><p className="text-xs text-slate-400">Age</p><p className="font-bold text-lg text-white">{profileData.age}</p></div>
                    <div><p className="text-xs text-slate-400">Weight</p><p className="font-bold text-lg text-white">{profileData.weight} kg</p></div>
                    <div><p className="text-xs text-slate-400">Height</p><p className="font-bold text-lg text-white">{profileData.height} cm</p></div>
                    <div><p className="text-xs text-slate-400">Goal</p><p className="font-bold text-lg text-white truncate">{profileData.goal}</p></div>
                </div>
            </fieldset>

            <fieldset className="space-y-6">
                <legend className="text-xl font-semibold text-[#AFFF00] mb-4 w-full">2. Plan Customization</legend>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <SelectField name="language" label="Plan Language" value={formData.language} onChange={handleChange} options={LANGUAGE_OPTIONS} />
                    <InputField name="timeframe" label="Timeframe" unit="weeks" value={formData.timeframe} onChange={handleChange} error={errors.timeframe} isMultiNumber tooltipText="How many weeks you want the plan to be structured for. This helps the AI pace the intensity."/>
                </div>
                 <div className="bg-slate-800/50 p-4 rounded-lg text-center">
                    <div className="flex items-center justify-center gap-2 mb-1">
                      <p className="text-sm text-slate-400">Estimated Daily Calorie Target</p>
                      <Tooltip text="This is an estimate calculated using the Harris-Benedict formula based on your profile. The AI will build your diet plan around this target." />
                    </div>
                    <p className="text-3xl font-bold text-[#AFFF00]">{estimatedCalories} <span className="text-lg">kcal</span></p>
                 </div>
            </fieldset>
            
            <fieldset>
                <legend className="text-xl font-semibold text-[#AFFF00] mb-4 w-full">3. Preferences</legend>
                 <InputField name="waterIntake" label="Current Daily Water Intake" unit="liters" value={formData.waterIntake} onChange={handleChange} error={errors.waterIntake} isMultiNumber />
                <div className="mt-6">
                  <label className="text-sm font-medium text-slate-400 mb-2 block">Preferred Foods (optional)</label>
                  <div className="space-y-4">
                    {Object.entries(FOOD_PREFERENCES).map(([category, foods]) => (
                        <div key={category}>
                            <p className="font-semibold text-slate-300 text-sm mb-2">{category}</p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {foods.map(food => (
                                    <label key={food} className="flex items-center gap-2 text-sm text-slate-300 p-2 bg-slate-800/50 rounded-md cursor-pointer hover:bg-slate-700/50">
                                        <input
                                            type="checkbox"
                                            checked={formData.selectedPreferredFoods.includes(food)}
                                            onChange={() => handleFoodCheckboxChange(food)}
                                            className="w-4 h-4 bg-slate-700 border-slate-600 rounded text-[#AFFF00] focus:ring-[#AFFF00]/50"
                                        />
                                        {food}
                                    </label>
                                ))}
                            </div>
                        </div>
                    ))}
                  </div>
                </div>
                <div className="mt-6">
                    <InputField name="customPreferredFoods" label="Other Preferred Foods" placeholder="e.g., salmon, quinoa, spinach" value={formData.customPreferredFoods} onChange={handleChange} />
                    <p className="text-slate-500 text-xs mt-2">List any other foods you enjoy, separated by commas.</p>
                </div>
            </fieldset>

            <div className="pt-4">
                <button 
                type="submit" 
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-3 bg-[#AFFF00] hover:bg-lime-400 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed text-black font-bold py-3 px-4 rounded-lg transition-all duration-300 transform hover:scale-105"
                >
                <Sparkles className="w-5 h-5" />
                <span>{isLoading ? 'Crafting Your Plan...' : 'Generate My Plan'}</span>
                <ArrowRight className="w-5 h-5" />
                </button>
            </div>
        </form>
    </div>
  );
};

const CharacterAvatar: React.FC<{ gender: CharacterGender; level: number }> = ({ gender, level }) => {
    const maleBase = <path d="M40 90 L40 55 C40 40, 60 40, 60 55 L60 90 M50 55 C40 35, 60 35, 50 15 M40 90 L25 150 M60 90 L75 150 M30 95 L70 95" />;
    const femaleBase = <path d="M40 95 L40 60 C35 45, 65 45, 60 60 L60 95 M50 60 C40 40, 60 40, 50 20 M40 95 L30 150 M60 95 L70 150 M35 100 C40 90, 60 90, 65 100" />;

    const details = [
        { level: 3, male: <path d="M45 70 L55 70 M45 80 L55 80" />, female: <path d="M46 75 L54 75" /> },
        { level: 5, male: <path d="M42 60 L38 75 M58 60 L62 75 M45 65 C40 60, 60 60, 55 65" />, female: <path d="M42 65 L38 80 M58 65 L62 80" /> },
        { level: 7, male: <path d="M25 150 L20 120 L40 90 M75 150 L80 120 L60 90" />, female: <path d="M30 150 L25 125 L40 95 M70 150 L75 125 L60 95" /> },
        { level: 10, male: <path d="M50 55 L50 90 M45 90 L55 90" />, female: <path d="M50 60 L50 95" /> },
    ];

    return (
        <svg viewBox="0 0 100 160" className="w-24 h-40 drop-shadow-[0_0_10px_rgba(175,255,0,0.3)]">
            <g stroke="#AFFF00" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                {gender === CharacterGender.MALE ? maleBase : femaleBase}
                {details.map(d => level >= d.level && (
                    <g key={d.level} className="opacity-80">
                        {gender === CharacterGender.MALE ? d.male : d.female}
                    </g>
                ))}
            </g>
        </svg>
    );
};

const LevelUpModal: React.FC<{
    level: number;
    gender: CharacterGender;
    onClose: () => void;
}> = ({ level, gender, onClose }) => {
    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <div className="bg-gradient-to-br from-[#1e1e1e] to-[#151515] border-2 border-[#AFFF00]/30 rounded-2xl shadow-2xl p-8 text-center max-w-sm m-4" onClick={e => e.stopPropagation()}>
                <button onClick={onClose} className="absolute top-4 right-4 text-slate-500 hover:text-white">
                    <X />
                </button>
                <div className="flex justify-center mb-4">
                    <div className="relative">
                         <CharacterAvatar gender={gender} level={level} />
                         <Sparkles className="absolute -top-2 -right-2 w-8 h-8 text-yellow-300 animate-pulse" />
                    </div>
                </div>
                <h2 className="text-3xl font-bold text-[#AFFF00] mb-2">LEVEL UP!</h2>
                <p className="text-slate-300 text-lg mb-4">You've reached</p>
                <p className="text-6xl font-black text-white tracking-tighter mb-6">Level {level}</p>
                <button 
                    onClick={onClose}
                    className="w-full bg-[#AFFF00] hover:bg-lime-400 text-black font-bold py-2 px-4 rounded-lg transition-colors"
                >
                    Keep Going!
                </button>
            </div>
        </div>
    );
};

const WaterTracker: React.FC<{
    onLogWater: (amount: number) => void;
    dailyGoal: number; // in ml
    currentAmount: number; // in ml
}> = ({ onLogWater, dailyGoal, currentAmount }) => {
    const progress = dailyGoal > 0 ? (currentAmount / dailyGoal) * 100 : 0;
    const quickAddAmounts = [250, 500, 750];

    return (
        <div className="bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl p-6 h-full flex flex-col">
            <h3 className="text-xl font-bold text-slate-100 mb-4 flex items-center gap-2"><Droplet className="text-sky-400"/> Water Tracker</h3>
            <div className="flex-grow">
                <div className="relative w-full bg-slate-700 rounded-full h-6">
                    <div 
                        className="bg-sky-500 h-6 rounded-full transition-all duration-500" 
                        style={{width: `${Math.min(progress, 100)}%`}}
                    ></div>
                    <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">
                        {currentAmount} / {dailyGoal} ml
                    </span>
                </div>
                <div className="mt-4">
                    <p className="text-sm text-slate-400 mb-2">Quick Add:</p>
                    <div className="flex gap-2">
                        {quickAddAmounts.map(amount => (
                            <button key={amount} onClick={() => onLogWater(amount)} className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm font-semibold py-2 rounded-lg transition-colors">
                                +{amount}ml
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

const ActivityTracker: React.FC<{
    onLogActivity: (activity: Omit<ActivityLog, 'id' | 'date'>) => void;
}> = ({ onLogActivity }) => {
    const [formData, setFormData] = useState({
        type: '',
        duration: '',
        intensity: Intensity.MEDIUM,
        notes: ''
    });

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        if(!formData.type || !formData.duration) return;

        onLogActivity({
            ...formData,
            duration: Number(formData.duration)
        });
        setFormData({ type: '', duration: '', intensity: Intensity.MEDIUM, notes: '' });
    }

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        if(name === "duration" && !/^\d*$/.test(value)) return;
        setFormData(prev => ({ ...prev, [name]: value }));
    }

    const id = useId();

    return (
        <div className="bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl p-6">
            <h3 className="text-xl font-bold text-slate-100 mb-4">Log Custom Activity</h3>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex flex-col">
                    <label htmlFor={`${id}-type`} className="text-sm font-medium text-slate-400 mb-2">Workout Type</label>
                    <input
                        type="text"
                        id={`${id}-type`}
                        name="type"
                        value={formData.type}
                        onChange={handleChange}
                        placeholder="e.g., Running, Weightlifting"
                        className="bg-[#121212] border-2 border-slate-700 rounded-lg py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#AFFF00] focus:border-[#AFFF00] transition-colors"
                        required
                    />
                </div>
                <div className="grid grid-cols-2 gap-4">
                        <div className="flex flex-col">
                        <label htmlFor={`${id}-duration`} className="text-sm font-medium text-slate-400 mb-2">Duration (min)</label>
                        <input
                            type="text"
                            id={`${id}-duration`}
                            name="duration"
                            value={formData.duration}
                            onChange={handleChange}
                            placeholder="e.g., 30"
                            className="bg-[#121212] border-2 border-slate-700 rounded-lg py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#AFFF00] focus:border-[#AFFF00] transition-colors"
                            required
                        />
                    </div>
                    <div className="flex flex-col">
                        <label htmlFor={`${id}-intensity`} className="text-sm font-medium text-slate-400 mb-2">Intensity</label>
                        <select
                            id={`${id}-intensity`}
                            name="intensity"
                            value={formData.intensity}
                            onChange={handleChange}
                            className="w-full bg-[#121212] border-2 border-slate-700 rounded-lg py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#AFFF00] focus:border-[#AFFF00] transition-colors appearance-none"
                        >
                            {Object.values(Intensity).map(level => <option key={level} value={level}>{level}</option>)}
                        </select>
                    </div>
                </div>
                    <div className="flex flex-col">
                    <label htmlFor={`${id}-notes`} className="text-sm font-medium text-slate-400 mb-2">Notes (optional)</label>
                    <textarea
                        id={`${id}-notes`}
                        name="notes"
                        value={formData.notes}
                        onChange={handleChange}
                        rows={2}
                        placeholder="e.g., Felt strong today, new personal best!"
                        className="bg-[#121212] border-2 border-slate-700 rounded-lg py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#AFFF00] focus:border-[#AFFF00] transition-colors"
                    />
                </div>
                <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-2 bg-[#AFFF00] hover:bg-lime-400 text-black font-bold py-2 px-4 rounded-lg transition-colors"
                >
                    <PlusCircle className="w-5 h-5" />
                    Log Activity
                </button>
            </form>
        </div>
    );
};

const CharacterSelection: React.FC<{ onSelect: (gender: CharacterGender) => void }> = ({ onSelect }) => {
    return (
        <div className="text-center p-10 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl animate-fade-in">
            <User className="w-16 h-16 mx-auto text-[#AFFF00] mb-4" />
            <h2 className="text-2xl font-bold text-slate-200 mb-2">Choose Your Character</h2>
            <p className="text-slate-400 mb-8">Select an avatar to represent you on your fitness journey.</p>
            <div className="flex justify-center gap-8">
                <button onClick={() => onSelect(CharacterGender.MALE)} className="flex flex-col items-center gap-4 p-6 rounded-xl hover:bg-slate-800/50 transition-colors group">
                     <CharacterAvatar gender={CharacterGender.MALE} level={10} />
                    <span className="font-bold text-lg text-slate-300 group-hover:text-[#AFFF00]">Male</span>
                </button>
                <button onClick={() => onSelect(CharacterGender.FEMALE)} className="flex flex-col items-center gap-4 p-6 rounded-xl hover:bg-slate-800/50 transition-colors group">
                    <CharacterAvatar gender={CharacterGender.FEMALE} level={10} />
                    <span className="font-bold text-lg text-slate-300 group-hover:text-[#AFFF00]">Female</span>
                </button>
            </div>
        </div>
    )
};

const StatCard: React.FC<{ icon: React.ReactNode; label: string; value: string | number; unit?: string }> = ({ icon, label, value, unit }) => {
    return (
        <div className="bg-slate-800/50 p-4 rounded-lg flex items-center gap-4">
            <div className="text-[#AFFF00]">{icon}</div>
            <div>
                <p className="text-slate-400 text-sm">{label}</p>
                <p className="text-white font-bold text-lg">{value} <span className="text-sm text-slate-300">{unit}</span></p>
            </div>
        </div>
    );
};

const ProgressChart: React.FC<{ data: ActivityLog[] }> = ({ data }) => {
    const weeklyData = data
        .filter(d => d.type !== 'Water Intake' && d.duration)
        .reduce((acc, curr) => {
            const date = new Date(curr.date);
            const weekStartDate = new Date(date.setDate(date.getDate() - date.getDay()));
            const weekStart = weekStartDate.toISOString().split('T')[0];
            if (!acc[weekStart]) {
                acc[weekStart] = { total: 0, count: 0 };
            }
            acc[weekStart].total += curr.duration!;
            acc[weekStart].count += 1;
            return acc;
        }, {} as Record<string, {total: number, count: number}>);

    const labels = Object.keys(weeklyData).sort((a,b) => new Date(a).getTime() - new Date(b).getTime());
    const chartData = {
        labels: labels.map(l => formatDate(l)),
        datasets: [{
            label: 'Workout Minutes',
            data: labels.map(label => weeklyData[label].total),
            borderColor: '#AFFF00',
            backgroundColor: 'rgba(175, 255, 0, 0.2)',
            fill: true,
            tension: 0.4,
            pointBackgroundColor: '#AFFF00',
            pointRadius: 4,
        }]
    };
    
    const options = {
        responsive: true,
        plugins: {
            legend: { display: false },
            title: { display: false },
            tooltip: {
                callbacks: {
                    label: function(context: any) {
                        let label = context.dataset.label || '';
                        if (label) {
                            label += ': ';
                        }
                        if (context.parsed.y !== null) {
                            label += context.parsed.y + ' minutes';
                        }
                        return label;
                    }
                }
            }
        },
        scales: {
            y: {
                beginAtZero: true,
                grid: { color: 'rgba(255,255,255,0.1)' },
                ticks: { color: '#94a3b8' }
            },
            x: {
                grid: { display: false },
                ticks: { color: '#94a3b8' }
            }
        }
    };

    return <Line options={options} data={chartData} />;
};

const WorkoutHistory: React.FC<{ activityLog: ActivityLog[] }> = ({ activityLog }) => {
  const workoutLogs = activityLog
    .filter(log => log.type !== 'Water Intake')
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return (
    <div className="bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl p-6">
      <h3 className="text-xl font-bold text-slate-100 mb-4 flex items-center gap-2"><History /> Workout History</h3>
      <div className="space-y-3 max-h-80 overflow-y-auto pr-2">
        {workoutLogs.length > 0 ? (
          workoutLogs.map(log => (
            <div key={log.id} className="text-sm p-3 bg-slate-800/50 rounded-lg">
              <div className="flex justify-between items-start">
                <p className="font-semibold text-slate-200">{log.type}</p>
                <p className="text-xs text-slate-400">{formatDate(log.date)}</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-400 mt-2">
                {log.duration && <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {log.duration} min</span>}
                {log.intensity && <span className="flex items-center gap-1"><Zap className="w-3 h-3" /> {log.intensity}</span>}
              </div>
              {log.notes && <p className="text-xs text-slate-300 mt-2 pt-2 border-t border-slate-700/50 flex items-start gap-2"><StickyNote className="w-3 h-3 mt-0.5 flex-shrink-0" /> {log.notes}</p>}
            </div>
          ))
        ) : (
          <p className="text-slate-400 text-center pt-10">No activities logged yet.</p>
        )}
      </div>
    </div>
  );
};

const ProgressDashboard: React.FC<{
    activityLog: ActivityLog[];
    characterGender: CharacterGender;
}> = ({ activityLog, characterGender }) => {
    const { level, progress, activeDays, xpForNextLevel } = calculateLevel(activityLog);
    const totalWorkouts = activityLog.filter(log => log.type !== 'Water Intake').length;
    const totalDuration = activityLog.filter(log => log.type !== 'Water Intake').reduce((sum, log) => sum + (log.duration || 0), 0);

    return (
        <div className="space-y-8 animate-fade-in">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
                {/* Character and Level */}
                <div className="md:col-span-1 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                    <CharacterAvatar gender={characterGender} level={level} />
                    <h3 className="text-2xl font-bold text-white mt-4">Level {level}</h3>
                    <div className="w-full bg-slate-700 rounded-full h-2.5 mt-2">
                        <div className="bg-[#AFFF00] h-2.5 rounded-full" style={{width: `${(progress / xpForNextLevel) * 100}%`}}></div>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{progress} / {xpForNextLevel} XP to next level</p>
                </div>

                {/* Main Stats */}
                <div className="md:col-span-2 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <StatCard icon={<Dumbbell size={24}/>} label="Total Workouts" value={totalWorkouts} />
                        <StatCard icon={<Clock size={24}/>} label="Total Time" value={`${Math.floor(totalDuration / 60)}h ${totalDuration % 60}m`} />
                        <StatCard icon={<Calendar size={24}/>} label="Active Days" value={activeDays} />
                    </div>
                     <div className="bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl p-6">
                        <h3 className="text-xl font-bold text-slate-100 mb-4">Weekly Progress (Minutes)</h3>
                        <ProgressChart data={activityLog} />
                    </div>
                </div>
            </div>
            
            <WorkoutHistory activityLog={activityLog} />
        </div>
    );
};

const InfoModal: React.FC<{
    title: string;
    message: string;
    onClose: () => void;
}> = ({ title, message, onClose }) => {
    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <div className="bg-gradient-to-br from-[#1e1e1e] to-[#151515] border-2 border-[#AFFF00]/30 rounded-2xl shadow-2xl p-8 max-w-sm m-4" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-xl font-bold text-[#AFFF00]">{title}</h2>
                    <button onClick={onClose} className="text-slate-500 hover:text-white">
                        <X />
                    </button>
                </div>
                <p className="text-slate-300 text-sm mb-6">{message}</p>
                <button 
                    onClick={onClose}
                    className="w-full bg-[#AFFF00] hover:bg-lime-400 text-black font-bold py-2 px-4 rounded-lg transition-colors"
                >
                    Got it
                </button>
            </div>
        </div>
    );
};

const ProfileView: React.FC<{
    profile: UserProfile | null,
    onSave: (newProfile: UserProfile) => void,
    onReset: () => void,
    onLogActivity: (activity: Omit<ActivityLog, 'id' | 'date'>) => void,
}> = ({ profile, onSave, onReset, onLogActivity }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [formData, setFormData] = useState(() => {
        const initialProfile = profile || {
            age: 30,
            gender: Gender.MALE,
            weight: 80,
            height: 180,
            activityLevel: ActivityLevel.MODERATELY_ACTIVE,
            goal: FitnessGoal.GAIN_MUSCLE,
        };
        return {
            ...initialProfile,
            age: String(initialProfile.age),
            weight: String(initialProfile.weight),
            height: String(initialProfile.height),
            customGoal: !Object.values(FitnessGoal).includes(initialProfile.goal as FitnessGoal) ? initialProfile.goal : '',
        };
    });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [infoModalContent, setInfoModalContent] = useState<{ title: string; message: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (profile) {
            setFormData({
                ...profile,
                age: String(profile.age),
                weight: String(profile.weight),
                height: String(profile.height),
                customGoal: !Object.values(FitnessGoal).includes(profile.goal as FitnessGoal) ? profile.goal : '',
            });
        }
    }, [profile, isEditing]);

    const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            // This is a placeholder for actual file parsing.
            // For demonstration, we'll log a few generic activities.
            console.log(`Simulating import from ${file.name}`);
            onLogActivity({ type: 'Imported Workout', duration: 45, intensity: Intensity.MEDIUM, notes: `From file: ${file.name}` });
            onLogActivity({ type: 'Imported Steps Data', duration: 60, intensity: Intensity.LOW, notes: `From file: ${file.name}` });
            
            // Using window.alert for quick feedback
            alert(`Successfully simulated importing data from ${file.name}. Check your progress history.`);
            
            // Clear the file input value so the user can select the same file again
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        if (['age', 'weight', 'height'].includes(name)) {
            if (/^\d*\.?\d*$/.test(value)) {
                 setFormData(prev => ({ ...prev, [name]: value }));
            }
        } else {
             setFormData(prev => ({ ...prev, [name]: value }));
        }
    };
    
    const validateForm = (): boolean => {
      const newErrors: Record<string, string> = {};
      const fieldsToValidate: Array<keyof Pick<UserProfile, 'age' | 'weight' | 'height'>> = ['age', 'weight', 'height'];
      fieldsToValidate.forEach(field => {
        const value = formData[field];
        if (!value || Number(value) <= 0) {
          newErrors[field] = 'Please enter a valid positive number.';
        }
      });
      if (formData.goal === 'Custom...' && !formData.customGoal.trim()) {
        newErrors.customGoal = 'Please enter your custom goal.';
      }
      setErrors(newErrors);
      return Object.keys(newErrors).length === 0;
    }

    const handleSave = () => {
        if (validateForm()) {
            const finalGoal = formData.goal === 'Custom...' ? formData.customGoal : formData.goal;
            onSave({
                age: Number(formData.age),
                weight: Number(formData.weight),
                height: Number(formData.height),
                gender: formData.gender,
                activityLevel: formData.activityLevel,
                goal: finalGoal,
            });
            setIsEditing(false);
        }
    };

    const handleReset = () => {
        if (window.confirm("Are you sure you want to delete all your progress, profile, and plans? This action cannot be undone.")) {
            onReset();
        }
    };

    if (!profile && !isEditing) {
        return (
            <div className="text-center p-10 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl animate-fade-in">
                <User className="w-16 h-16 mx-auto text-[#AFFF00] mb-4" />
                <h2 className="text-2xl font-bold text-slate-200 mb-2">Create Your Profile</h2>
                <p className="text-slate-400 mb-8">Enter your details to get started with personalized fitness plans.</p>
                <button onClick={() => setIsEditing(true)} className="flex items-center justify-center gap-2 bg-[#AFFF00] hover:bg-lime-400 text-black font-bold py-2 px-6 rounded-lg transition-colors mx-auto">
                    Create Profile
                </button>
            </div>
        )
    }

    if (isEditing) {
        const goalOptions = [...Object.values(FitnessGoal), {value: 'Custom...', label: 'Custom...'}]
        return (
            <div className="bg-[#1e1e1e]/50 border border-slate-800 p-6 sm:p-8 rounded-2xl shadow-2xl max-w-2xl mx-auto animate-fade-in">
                <h2 className="text-2xl font-bold text-[#AFFF00] mb-6">{profile ? 'Edit Profile' : 'Create Profile'}</h2>
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                         <InputField name="age" label="Age" value={formData.age} onChange={handleChange} error={errors.age} />
                         <SelectField name="gender" label="Gender" value={formData.gender} onChange={handleChange} options={GENDER_OPTIONS} />
                         <InputField name="weight" label="Weight" unit="kg" value={formData.weight} onChange={handleChange} error={errors.weight} />
                         <InputField name="height" label="Height" unit="cm" value={formData.height} onChange={handleChange} error={errors.height} />
                    </div>
                     <SelectField name="activityLevel" label="Activity Level" value={formData.activityLevel} onChange={handleChange} options={ACTIVITY_LEVEL_OPTIONS} tooltipText="This helps determine your daily calorie needs. Be honest about your typical week!" />
                     <SelectField name="goal" label="Primary Goal" value={formData.goal} onChange={handleChange} options={goalOptions} tooltipText="Your goal adjusts the calorie recommendation and workout focus (e.g., muscle gain vs. weight loss)." />
                     {formData.goal === 'Custom...' && (
                        <InputField name="customGoal" label="Custom Goal" value={formData.customGoal} onChange={handleChange} error={errors.customGoal} placeholder="e.g., Improve marathon time" />
                     )}
                     <div className="flex justify-end gap-4 pt-4">
                        <button onClick={() => setIsEditing(false)} className="bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-6 rounded-lg transition-colors">Cancel</button>
                        <button onClick={handleSave} className="bg-[#AFFF00] hover:bg-lime-400 text-black font-bold py-2 px-6 rounded-lg transition-colors">Save</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-[#1e1e1e]/50 border border-slate-800 p-6 sm:p-8 rounded-2xl shadow-2xl max-w-2xl mx-auto animate-fade-in">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-[#AFFF00]">Your Profile</h2>
              <button onClick={() => setIsEditing(true)} className="bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-4 rounded-lg transition-colors">Edit Profile</button>
            </div>
            <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                    <StatCard icon={<User size={24}/>} label="Age" value={profile?.age || 'N/A'} />
                    <StatCard icon={<Weight size={24}/>} label="Weight" value={profile?.weight || 'N/A'} unit="kg" />
                    <StatCard icon={<Zap size={24}/>} label="Height" value={profile?.height || 'N/A'} unit="cm" />
                    <StatCard icon={<Award size={24}/>} label="Gender" value={profile?.gender || 'N/A'} />
                </div>
                <StatCard icon={<LineChart size={24}/>} label="Activity Level" value={profile?.activityLevel || 'N/A'} />
                <StatCard icon={<Target size={24}/>} label="Primary Goal" value={profile?.goal || 'N/A'} />
            </div>

            <div className="mt-8 pt-6 border-t border-slate-700">
                <h3 className="text-lg font-semibold text-slate-200 mb-4">Data Sync & Import</h3>
                <p className="text-sm text-slate-400 mb-4">
                    Connect to services to automatically sync activities, or import data from a file.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <button onClick={() => setInfoModalContent({ title: 'Connect Google Fit', message: 'This feature would allow My Fitness Coach to automatically sync your workouts, steps, and weight from Google Fit. A full implementation would require you to authenticate with your Google account. This is a conceptual feature for demonstration.' })} className="flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-4 rounded-lg transition-colors">
                        <HeartPulse className="w-5 h-5" />
                        <span>Connect Google Fit</span>
                    </button>
                    <button onClick={() => setInfoModalContent({ title: 'Connect Apple Health', message: 'Direct web integration with Apple Health is not possible. This feature would guide you on how to export your data from the Health app and import it here using the file import option. This is a conceptual feature for demonstration.' })} className="flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-4 rounded-lg transition-colors">
                        <Smartphone className="w-5 h-5" />
                        <span>Connect Apple Health</span>
                    </button>
                </div>
                <div className="mt-4">
                    <input type="file" ref={fileInputRef} onChange={handleFileImport} className="hidden" accept=".csv,.json,.txt" />
                    <button onClick={() => fileInputRef.current?.click()} className="w-full flex items-center justify-center gap-2 text-sm text-sky-300 hover:text-sky-200 bg-sky-900/20 hover:bg-sky-900/40 font-semibold py-2 px-4 rounded-lg transition-colors">
                        <UploadCloud className="w-4 h-4" /> Import Activity File
                    </button>
                </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-700">
                <button onClick={handleReset} className="w-full flex items-center justify-center gap-2 text-sm text-red-400 hover:text-red-300 bg-red-900/20 hover:bg-red-900/40 font-semibold py-2 px-4 rounded-lg transition-colors">
                    <Trash2 className="w-4 h-4" /> Reset All Data
                </button>
            </div>
            {infoModalContent && (
                <InfoModal 
                    title={infoModalContent.title}
                    message={infoModalContent.message}
                    onClose={() => setInfoModalContent(null)}
                />
            )}
        </div>
    );
};

const MuscleGroupDiagram: React.FC<{ highlightedMuscles: string[] }> = ({ highlightedMuscles }) => {
    const muscleMap: Record<string, string> = {
      'Chest': 'M60,100 L70,100 L70,120 L60,120 Z M90,100 L100,100 L100,120 L90,120 Z',
      'Shoulders': 'M55,90 L70,95 L65,105 L50,100 Z M95,90 L110,95 L115,105 L100,100 Z',
      'Biceps': 'M65,125 L70,145 L60,145 L55,125 Z M95,125 L100,145 L110,145 L115,125 Z',
      'Triceps': 'M65,125 L70,145 L60,145 L55,125 Z M95,125 L100,145 L110,145 L115,125 Z', // Same as biceps for simplicity
      'Abs': 'M75,125 L95,125 L95,150 L75,150 Z',
      'Obliques': 'M70,125 L75,125 L75,150 L70,150 Z M95,125 L100,125 L100,150 L95,150 Z',
      'Back': 'M72,105 L98,105 L98,150 L72,150 Z', // Upper/Lower back combined
      'Lats': 'M70,120 L75,145 L65,145 Z M100,120 L95,145 L105,145 Z',
      'Glutes': 'M70,155 L100,155 L100,175 L70,175 Z',
      'Quads': 'M70,180 L80,220 L70,220 Z M90,180 L100,220 L90,220 Z',
      'Hamstrings': 'M70,180 L80,220 L70,220 Z M90,180 L100,220 L90,220 Z', // Same as quads for simplicity
      'Calves': 'M75,225 L85,250 L70,250 Z M95,225 L105,250 L90,250 Z',
    };

    return (
        <svg viewBox="50 70 70 200" className="w-40 h-auto mx-auto">
            {/* Base Body Shape */}
            <path d="M82,75 A12,12 0 1,1 82,74.9" fill="#e0e0e0" /> {/* Head */}
            <path d="M75,90 L95,90 L100,155 L70,155 Z" fill="#e0e0e0" /> {/* Torso */}
            <path d="M60,95 L70,95 L70,150 L55,150 Z M100,95 L110,95 L115,150 L100,150 Z" fill="#e0e0e0" /> {/* Arms */}
            <path d="M70,155 L83,155 L80,250 L70,250 Z M87,155 L100,155 L100,250 L90,250 Z" fill="#e0e0e0" /> {/* Legs */}
            
            {/* Highlighted Muscles */}
            {highlightedMuscles.map(muscle => {
                const pathData = Object.keys(muscleMap).find(key => muscle.toLowerCase().includes(key.toLowerCase()));
                if (pathData) {
                    return <path key={muscle} d={muscleMap[pathData]} fill="#AFFF00" fillOpacity="0.7" />;
                }
                return null;
            })}
        </svg>
    );
};

const ExerciseDetailModal: React.FC<{
    exercise: Exercise | null,
    onClose: () => void,
}> = ({ exercise, onClose }) => {
    if (!exercise) return null;
    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <div className="bg-gradient-to-br from-[#1e1e1e] to-[#151515] border-2 border-[#AFFF00]/30 rounded-2xl shadow-2xl p-6 sm:p-8 text-left max-w-2xl w-full m-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-start">
                    <h2 className="text-2xl font-bold text-[#AFFF00] mb-4">{exercise.name}</h2>
                    <button onClick={onClose} className="text-slate-500 hover:text-white">
                        <X />
                    </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                        <h3 className="text-lg font-semibold text-slate-200 mb-2">Instructions</h3>
                        <ul className="list-decimal list-inside space-y-2 text-slate-300 text-sm">
                            {exercise.instructions.map((step, i) => <li key={i}>{step}</li>)}
                        </ul>
                        {exercise.variations && exercise.variations.length > 0 && (
                            <div className="mt-6">
                                <h3 className="text-lg font-semibold text-slate-200 mb-2">Workout Variations</h3>
                                <ul className="list-disc list-inside space-y-1 text-slate-300 text-sm">
                                    {exercise.variations.map((variation, i) => <li key={i}>{variation}</li>)}
                                </ul>
                            </div>
                        )}
                    </div>
                    <div className="text-center">
                        <h3 className="text-lg font-semibold text-slate-200 mb-2">Muscle Groups Trained</h3>
                        <MuscleGroupDiagram highlightedMuscles={exercise.muscleGroups} />
                        <div className="flex flex-wrap justify-center gap-2 mt-4">
                            {exercise.muscleGroups.map(group => (
                                <span key={group} className="text-xs font-medium px-2 py-1 rounded-full bg-[#AFFF00]/20 text-[#AFFF00]">
                                    {group}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="mt-6 text-center">
                    <button className="w-full sm:w-auto bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-6 rounded-lg transition-colors">
                        Watch a Demo (Placeholder)
                    </button>
                </div>
            </div>
        </div>
    );
};

// --- MAIN APP ---
const App: React.FC = () => {
    type AppState = 'init' | 'character' | 'dashboard' | 'loading' | 'error';
    const [appState, setAppState] = useState<AppState>('init');
    const [currentPlan, setCurrentPlan] = useState<SavedPlan | null>(null);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [characterGender, setCharacterGender] = useState<CharacterGender | null>(null);
    const [activityLog, setActivityLog] = useState<ActivityLog[]>([]);
    const [dislikedMeals, setDislikedMeals] = useState<string[]>([]);
    const [levelUpInfo, setLevelUpInfo] = useState<{ level: number } | null>(null);
    const [errorMessage, setErrorMessage] = useState('');
    const [currentTab, setCurrentTab] = useState<'plan' | 'progress' | 'generator' | 'profile'>('plan');
    const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    // --- Data Persistence Hooks ---
    useEffect(() => {
        try {
            const storedProfile = localStorage.getItem('userProfile');
            const storedCharacter = localStorage.getItem('characterGender');
            const storedPlan = localStorage.getItem('currentPlan');
            const storedLog = localStorage.getItem('activityLog');
            const storedDislikes = localStorage.getItem('dislikedMeals');

            const profile = storedProfile ? JSON.parse(storedProfile) : null;
            const character = storedCharacter ? JSON.parse(storedCharacter) : null;
            const plan = storedPlan ? JSON.parse(storedPlan) : null;
            
            setUserProfile(profile);
            setCharacterGender(character);
            setCurrentPlan(plan);
            if (storedLog) setActivityLog(JSON.parse(storedLog));
            if (storedDislikes) setDislikedMeals(JSON.parse(storedDislikes));

            if (profile && character && plan) {
                setAppState('dashboard');
            } else if (profile && !character) {
                setAppState('character');
            } else {
                setAppState('dashboard'); // Go to dashboard, profile tab will prompt for creation
                setCurrentTab('profile');
            }

        } catch (error) {
            console.error("Failed to load data from localStorage", error);
            setAppState('dashboard'); // Default to a safe state
        }
    }, []);
    
    const saveDataToLocal = (key: string, data: any) => {
        try {
            localStorage.setItem(key, JSON.stringify(data));
        } catch (error) {
            console.error(`Failed to save ${key} to localStorage`, error);
        }
    };
    
    // --- Core Logic Functions ---
    const handleGeneratePlan = async (data: UserData) => {
        setIsGenerating(true);
        setAppState('loading');
        setErrorMessage('');
        try {
            const newPlan = await generateFitnessPlan(data, dislikedMeals);
            const newSavedPlan: SavedPlan = {
                id: new Date().toISOString(),
                date: new Date().toISOString(),
                userData: data,
                plan: newPlan,
                completionStatus: {}
            };
            setCurrentPlan(newSavedPlan);
            saveDataToLocal('currentPlan', newSavedPlan);

            if (characterGender) {
                setAppState('dashboard');
                setCurrentTab('plan');
            } else {
                setAppState('character');
            }
        } catch (error: any) {
            setErrorMessage(error.message || 'An unknown error occurred.');
            setAppState('error');
        } finally {
            setIsGenerating(false);
        }
    };
    
    const handleCharacterSelect = (gender: CharacterGender) => {
        setCharacterGender(gender);
        saveDataToLocal('characterGender', gender);
        setAppState('dashboard');
        setCurrentTab('plan');
    };
    
    const handleSaveProfile = (newProfile: UserProfile) => {
        setUserProfile(newProfile);
        saveDataToLocal('userProfile', newProfile);
    };

    const handleLogActivity = (activity: Omit<ActivityLog, 'id' | 'date'>) => {
        const newLog: ActivityLog = {
            ...activity,
            id: new Date().toISOString(),
            date: new Date().toISOString()
        };
        
        const oldLevel = calculateLevel(activityLog).level;
        const updatedLog = [...activityLog, newLog];
        setActivityLog(updatedLog);
        saveDataToLocal('activityLog', updatedLog);
        const newLevel = calculateLevel(updatedLog).level;

        if (newLevel > oldLevel) {
            setLevelUpInfo({ level: newLevel });
        }
    };

    const handleLogWater = (amount: number) => { // amount in ml
        handleLogActivity({ type: 'Water Intake', amount });
    };

    const handleToggleItemCompletion = (day: string, itemType: 'workout' | 'meal', itemName: string, isComplete: boolean) => {
        if (!currentPlan) return;

        const updatedStatus = JSON.parse(JSON.stringify(currentPlan.completionStatus)) as CompletionStatus;
        if (!updatedStatus[day]) {
            updatedStatus[day] = { workouts: [], meals: [] };
        }

        const list = itemType === 'workout' ? updatedStatus[day].workouts : updatedStatus[day].meals;
        
        if (isComplete) {
            if (!list.includes(itemName)) {
                list.push(itemName);
                if (itemType === 'workout') {
                   handleLogActivity({
                       type: itemName.split('(')[0].trim(),
                       duration: 45, // Default duration for plan workout
                       intensity: Intensity.MEDIUM,
                       notes: `Completed from plan: ${itemName}`
                   });
                }
            }
        } else {
            const index = list.indexOf(itemName);
            if (index > -1) {
                list.splice(index, 1);
            }
        }
        
        const updatedPlan = { ...currentPlan, completionStatus: updatedStatus };
        setCurrentPlan(updatedPlan);
        saveDataToLocal('currentPlan', updatedPlan);
    };
    
    const handleRateMeal = (mealDescription: string, rating: 'good' | 'bad') => {
        let updatedDislikes = [...dislikedMeals];
        const isDisliked = updatedDislikes.includes(mealDescription);

        if (rating === 'bad') {
            if (!isDisliked) {
                updatedDislikes.push(mealDescription);
            }
        } else { // rating === 'good'
            if (isDisliked) {
                updatedDislikes = updatedDislikes.filter(m => m !== mealDescription);
            }
        }
        setDislikedMeals(updatedDislikes);
        saveDataToLocal('dislikedMeals', updatedDislikes);
    };
    
    const resetAllData = () => {
        localStorage.clear();
        setCurrentPlan(null);
        setUserProfile(null);
        setCharacterGender(null);
        setActivityLog([]);
        setDislikedMeals([]);
        setAppState('dashboard');
        setCurrentTab('profile');
    };

    const renderHeader = () => {
        return (
            <header className="flex flex-col sm:flex-row justify-between items-center mb-8 gap-4">
              <div className="flex items-center gap-3">
                <Dumbbell className="w-8 h-8 text-[#AFFF00]" />
                <h1 className="text-3xl font-bold tracking-tight text-slate-100">{APP_NAME}</h1>
              </div>
              <nav className="flex items-center gap-1 p-1 bg-slate-800 rounded-lg">
                <button onClick={() => setCurrentTab('plan')} className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${currentTab === 'plan' ? 'bg-[#1e1e1e] text-[#AFFF00]' : 'text-slate-300 hover:bg-slate-700'}`}>My Plan</button>
                <button onClick={() => setCurrentTab('progress')} className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${currentTab === 'progress' ? 'bg-[#1e1e1e] text-[#AFFF00]' : 'text-slate-300 hover:bg-slate-700'}`}>Progress</button>
                <button onClick={() => setCurrentTab('generator')} className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${currentTab === 'generator' ? 'bg-[#1e1e1e] text-[#AFFF00]' : 'text-slate-300 hover:bg-slate-700'}`}>Generator</button>
                <button onClick={() => setCurrentTab('profile')} className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${currentTab === 'profile' ? 'bg-[#1e1e1e] text-[#AFFF00]' : 'text-slate-300 hover:bg-slate-700'}`}>Profile</button>
              </nav>
            </header>
        );
    };

    const renderContent = () => {
        if (appState === 'loading') return <LoadingSpinner />;
        if (appState === 'error') return <ErrorMessage message={errorMessage} onRetry={() => setAppState('dashboard')} />;
        if (appState === 'character') return userProfile && <CharacterSelection onSelect={handleCharacterSelect} />;

        if (currentTab === 'plan') {
            if (!currentPlan) {
                return (
                    <div className="text-center p-10 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl animate-fade-in">
                        <Sparkles className="w-16 h-16 mx-auto text-[#AFFF00] mb-4" />
                        <h2 className="text-2xl font-bold text-slate-200 mb-2">No Active Plan</h2>
                        <p className="text-slate-400 mb-8">Go to the "Generator" tab to create your first personalized fitness plan.</p>
                        <button onClick={() => setCurrentTab('generator')} className="flex items-center justify-center gap-2 bg-[#AFFF00] hover:bg-lime-400 text-black font-bold py-2 px-6 rounded-lg transition-colors mx-auto">
                            Go to Generator
                        </button>
                    </div>
                );
            }
            const today = new Date().toISOString();
            const dailyWaterLogs = activityLog.filter(log => log.type === 'Water Intake' && formatDate(log.date) === formatDate(today));
            const currentWaterIntake = dailyWaterLogs.reduce((sum, log) => sum + (log.amount || 0), 0);

            return (
                <div className="space-y-8">
                  <PlanDisplay 
                      plan={currentPlan.plan}
                      completionStatus={currentPlan.completionStatus}
                      onToggleItemCompletion={handleToggleItemCompletion}
                      onRateMeal={handleRateMeal}
                      dislikedMeals={dislikedMeals}
                      onExerciseClick={setSelectedExercise}
                  />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <WaterTracker 
                          onLogWater={handleLogWater}
                          dailyGoal={currentPlan.plan.recommendedWaterIntake * 1000}
                          currentAmount={currentWaterIntake}
                      />
                      <ActivityTracker onLogActivity={handleLogActivity} />
                  </div>
                </div>
            )
        }
        if (currentTab === 'progress') {
             if (!characterGender) {
                 return (
                    <div className="text-center p-10 bg-[#1e1e1e]/50 border border-slate-800 rounded-2xl animate-fade-in">
                        <User className="w-16 h-16 mx-auto text-[#AFFF00] mb-4" />
                        <h2 className="text-2xl font-bold text-slate-200 mb-2">Character Needed</h2>
                        <p className="text-slate-400">Please choose a character in the generator after creating a plan to see your progress.</p>
                    </div>
                );
             }
            return <ProgressDashboard
              activityLog={activityLog}
              characterGender={characterGender}
            />;
        }
        if (currentTab === 'generator') {
            return <UserInputForm onSubmit={handleGeneratePlan} isLoading={isGenerating} profileData={userProfile} initialData={currentPlan?.userData} />;
        }
        if (currentTab === 'profile') {
            return <ProfileView profile={userProfile} onSave={handleSaveProfile} onReset={resetAllData} onLogActivity={handleLogActivity} />;
        }
    };

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 font-sans">
          {renderHeader()}
          <main>
            {renderContent()}
          </main>
          {levelUpInfo && characterGender && (
                <LevelUpModal 
                    level={levelUpInfo.level}
                    gender={characterGender}
                    onClose={() => setLevelUpInfo(null)} 
                />
            )}
            <ExerciseDetailModal exercise={selectedExercise} onClose={() => setSelectedExercise(null)} />
        </div>
    );
};

const root = ReactDOM.createRoot(document.getElementById('root')!);
root.render(<App />);