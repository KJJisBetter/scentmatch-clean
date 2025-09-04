export default function HomePage() {
  return (
    <main className="container mx-auto px-4 py-8">
      <h1 className="text-4xl font-bold text-center mb-8">
        ScentMatch
      </h1>
      <p className="text-xl text-center text-gray-600 mb-12">
        AI-Powered Fragrance Discovery Platform
      </p>
      
      <div className="grid md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold mb-4">Take the Quiz</h2>
          <p className="text-gray-600 mb-4">
            Discover fragrances that match your personality and preferences
          </p>
        </div>
        
        <div className="bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold mb-4">Browse Fragrances</h2>
          <p className="text-gray-600 mb-4">
            Explore our catalog of {/* Dynamic count will be added */} fragrances
          </p>
        </div>
        
        <div className="bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold mb-4">Get Recommendations</h2>
          <p className="text-gray-600 mb-4">
            AI-powered suggestions based on your preferences
          </p>
        </div>
      </div>
    </main>
  )
}