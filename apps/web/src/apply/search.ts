import type { Platform } from "./common";
export function searchURL(platform: Platform, word: string, city: string) {
  const url = new URL(
    platform === "Boss直聘"
      ? "https://www.zhipin.com/web/geek/job"
      : "https://www.shixiseng.com/interns",
  );
  const cities: Record<string, string> = {
    北京: "101010100",
    上海: "101020100",
    广州: "101280100",
    深圳: "101280600",
    杭州: "101210100",
    成都: "101270100",
    武汉: "101200100",
    南京: "101190100",
  };
  url.searchParams.set(platform === "Boss直聘" ? "query" : "keyword", word);
  const cityCode = platform === "Boss直聘" ? cities[city] : city;
  if (cityCode) url.searchParams.set("city", cityCode);
  return url.href;
}
