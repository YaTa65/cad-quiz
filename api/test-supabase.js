import { supabase } from "./supabase.js";

export default async function handler(req, res) {
  try {
    const { data, error } = await supabase
      .from("users")
      .select("id")
      .limit(1);

    if (error) {
      throw error;
    }

    return res.status(200).json({
      success: true,
      message: "Supabase HTTPS接続成功！"
    });

  } catch (error) {
    console.error("Supabase test error:", error);

    return res.status(500).json({
      success: false,
      message: "Supabase接続失敗"
    });
  }
}