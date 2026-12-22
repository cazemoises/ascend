// Built and run while the image is built: a broken compiler stops the deploy
// instead of failing students.
public class Solution
{
    public static string dobrar(List<double> v) => string.Join(" ", v.Select(n => (n * 2).ToString("F1"))) + " é";
}
class Runner
{
    static void Main() => Console.WriteLine(Solution.dobrar(Console.In.ReadToEnd().Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(double.Parse).ToList()));
}
